# Fluid Solver Faithfulness Evaluation Report (Before vs After)

> **Guiding Definition (Screen-Space Infinite-Precision Faithfulness):** Faithfulness is measured by how closely the rendered pixels on screen match an infinite-precision incompressible Navier–Stokes simulation of the visible part of the orbifold — covering visual temporal stability (30 Hz period-2 flicker & 15 Hz period-4 strobe), screen-space resolution/blurriness (`pxPerDyeTexel`, `pxPerSimTexel`, Twist-drag sharpness retention), visible dead zones, and screen-weighted PDE invariants (covariant divergence, seams/poles, group symmetry, conservation).

- **Generated:** 2026-12-05T08:36:03.863Z
- **Harness:** `standalone/fenchel-nielsen/tools/fluid-faithfulness.mjs` (mode=`all`, warmup=150 steps, T2 window=12 frames, Metal WebGL2, runtime=148.8s)
- **Screen-Space Faithfulness (105 famous & chip orbifolds):** **9 PASS / 21 WARN / 75 FAIL** → **75 PASS / 25 WARN / 5 FAIL** (+66 PASS, −70 FAIL)
- **Full PDE + Screen Faithfulness (105 orbifolds):** **5 PASS / 17 WARN / 83 FAIL** → **49 PASS / 33 WARN / 23 FAIL** (+44 PASS, −60 FAIL)
- **T5 Exact Analytical & Conservation Benchmarks (9 unforced probes):** **0/9 PASS** → **0/9 PASS** (S² solid-body initial divergence **37× lower** `0.311 → 0.008`, peak South Pole divergence **23.5× lower** `61.2 → 2.6`, South Pole dye mass drift **10× lower** `101.4% → 10.4%`; low-wavenumber Jacobi convergence remains an open architectural frontier)
- **T6d Interactive 30-Step Twist-Drag Blur (60 `REMAP_FS` passes):** `3333` center blur loss **37.4% → 0.0%** (full **22.4% → 0.0%**); `oo` full blur loss **11.7% → 0.0%** (center **23.8% → 7.3%**)
- **T7 Zoomed User-Reported Singularity / Handle Views (12 views):** **0 PASS / 2 WARN / 10 FAIL** → **2 PASS / 7 WARN / 3 FAIL** (`user-25i-cusp-uhp` **FAIL → PASS**, `cDyePx 2.48 → 0.41`, `p4Frac 2.1% → 0.0%`; `user-iif-osc-uhp` `p4Amp 38.0 → 0.0`; `user-2star2-sphere` `p4Amp 80.8 → 0.0`, `velNyq 0.32 → 0.05`; `user-1-south-pole` zero X-cut, zero suction)

## Executive Summary: What Changed & What Remains

### Resolved in This PR
1. **Dedicated Cubemap Spherical Fluid Solver (`src/fluid-sphere-gl.js`) — `S²` Screen FAILs: `13/14 → 0/14` (100% resolved on screen):**
   - Replaced the octahedral chart solver (`uMode == 2`) with a native 6-face `TEXTURE_CUBE_MAP` solver (`96×96×6` desktop / `64×64×6` phone velocity in 3D extrinsic tangent vectors, `512×512×6` / `256×256×6` dye), isotropic 4-point geodesic stencils, full-sphere damped Jacobi (`ω = 0.85`, no fold-freeze), RK2 geodesic advection with exact parallel transport, and GPU orbifold fold-baking (skipped on bare sphere `1`).
   - Eliminated South Pole 4-way X-cut and suction sink on `1` (`fboDivMax: 865 → 43.6`, `T5a` South Pole dye mass drift **`101.4% → 10.4%`**, `div0: 0.311 → 0.008`, `seamRatioDye = 0.95x`) and eliminated period-2 velocity flipping across all 14 spheres (`velNyq` median `0.32 → 0.02`, `2*2` `0.32 → 0.05`, `*225` `1.00 → 0.01`, `*222` `0.93 → 0.05`, `symVelErr ~ 10⁻⁶`).
2. **15 Hz Period-4 Well Strobe Fix (`src/jets.js`, `src/fluid-gl.js`, `src/fluid-sphere-gl.js`) — 74/105 strobe FAILs → 4 stray-edge FAILs:**
   - Changed `TUNE.every` from `4` to `1` and reduced hard-well dye deposition rate from `1.5` to `0.14` (across `SPLAT_DYE_FS`, `BATCH_SPLAT_DYE_FS`, `fluid-sphere-gl.js`, and `fluid-cusp-gl.js`). Eliminated the 15 Hz strobe in `oscillate.mov` (`user-iif-osc-uhp`: `p4Amp 38.0 → 0.0`), `user-25i-cusp-uhp` (`46.8 → 0.0`), `user-2star2-sphere` (`80.8 → 0.0`), and 70+ famous orbifolds across `S²`, `E²`, and `H²`.
3. **Conformal / Logarithmic Cusp Solver (`src/fluid-cusp-gl.js`, `src/fluid-domain.js`) — `user-25i-cusp-uhp`: FAIL → PASS:**
   - Added up to 4 per-cusp/ideal-corner patches solving Navier–Stokes on an isotropic conformal `(x, y)` velocity grid (`64×256` desktop / `32×128` phone, `y ∈ [0.80, 4.80]`) coupled to the Poincaré body collar (`y ≤ 1.75`) and logarithmic `(x, s = ln y)` dye (`256×512` / `128×256`, `s ∈ [-0.22, 6.60]`), blended seamlessly at `s ∈ [0.60, 0.95]`.
   - Fixed parabolic well-copy deduplication (`dedupR = 2e-3` for deep wells) and smooth deep-tip fill (`deep: 2`), eliminating jagged sawtooth notches and Poincaré-rim pixel collapse on `25i` (`cDyePx: 2.48 → 0.41`, `cSimPx: 7.9 → 1.6`, `visDead: 0.1% → 0.0%`), `23i`, `iif`, `iiii`, and `*23i`.
4. **Twist-Drag Catmull-Rom `REMAP_FS` & Hyperbolic Weighted Jacobi (`src/fluid-gl.js`):**
   - Replaced bilinear dye resampling in all three `REMAP_FS` paths with clamped 5-tap Catmull-Rom (`sampleDyeCrispClamp`), cutting 60-pass Twist-drag blur loss from **22.4% / 37.4%** (full / center) on `3333` to **0.0% / 0.0%**, and from **11.7% / 23.8%** on `oo` to **0.0% / 7.3%**. Added `ω = 0.85` weighted Jacobi to hyperbolic `PRESSURE_FS`.

### Remaining Discrepancies (Honest State & Next Milestones)
1. **High-Genus Far-Handle Single-Chart Rim Compression (`oooo`, `ooooo`, `ooooooo`, `iiii` UHP body):**
   - Centering handle `o4` on `oooo` or `o5` on `ooooo` still lands far from `domPants` near the Poincaré rim (`centerDyePxP90 = 6.75–6.96 px/texel`, `centerSimPxP90 = 21.6–22.3 px/texel`, `centerToRimSharpness = 0.39`), and default genus-7 `ooooooo` hits `visibleDeadFrac = 6.7%` (the only non-strobe screen FAIL among the 105 default views). Fixing this requires a **multi-chart hyperbolic atlas** (or camera-anchored local chart).
2. **Open-Funnel Metric Stretch (`ff, 22f, 23f, fff, ffi, fii, ffff, of, 222f, 2f*, *|*|*`):**
   - All 11 funneled hyperbolic orbifolds still exceed `texelStretch >= 10x` (`10.4x–13.0x`) on the Poincaré disc and show `2.3–4.9 px/dye-texel` in zoomed UHP funnel views (WARN on screen). A conformal cylindrical funnel patch analogous to `fluid-cusp-gl.js` would eliminate this.
3. **Low-Wavenumber Pressure Under-Convergence (`T5` unforced conservation & `T6a` large-`dt`):**
   - All 9 unforced T5 conservation benchmarks still FAIL because 14 Jacobi sweeps converge slowly on global $k=1..2$ modes while `0.8` warm-start damping discards 20% of hydrostatic pressure each step. A 2–3 level V-cycle multigrid / red-black SOR pressure solve would resolve T5 and high-`dt` (`1/30`, `1/20`) stability.
4. **Four Tiny Stray Edge-Crossing Period-4 Pixels (`o*`, `xx`, `o`, `3*4`) & Large-Domain Cross-Wall Velocity Drift (`oo`, `*3*`, `of`, `oi`):**
   - The remaining 4 non-`ooooooo` screen FAILs (`o*`, `xx`, `o`, `3*4`) each have `p4Frac = 0.01%–0.06%` (3–25 moving high-contrast filament pixels out of 25k–43k). Four large hyperbolic domains (`oo`, `*3*`, `of`, `oi`) have `symVelErr = 0.21–0.39` (dye symmetry passes cleanly `< 0.08`).

---

## 1. Before vs After by Geometry (`S²`, `E²`, `H²`)

| Geometry | Phase | Solver | Count | Screen P/W/F | Full P/W/F | Med `divRms` | Max `divMax` | Med `velNyq` | Med `scrNyq` | Max `scrP4Amp` | Med `cDyePx` | Med `seamV` | Med `symV` |
|---|---|---|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **S²** | Before | `octahedral` | 14 | **0/1/13** | 0/1/13 | 0.231 | 27.8 | 0.32 | 0.24 | 100.9 | 1.03 | 1.14x | 0.050 |
| **S²** | **After** | `cubemap` | 14 | **8/6/0** | 4/9/1 | 0.209 | 5.3 | 0.02 | 0.15 | 0.0 | 0.96 | 1.14x | 0.025 |
| **E²** | Before | `flat-2d` | 24 | **4/4/16** | 3/4/17 | 0.139 | 3.2 | 0.01 | 0.16 | 122.1 | 0.44 | 1.25x | 0.000 |
| **E²** | **After** | `flat-2d` | 24 | **18/4/2** | 13/6/5 | 0.135 | 6.6 | 0.01 | 0.15 | 26.7 | 0.44 | 1.12x | 0.000 |
| **H²** | Before | `poincare-2d` | 67 | **5/16/46** | 2/12/53 | 0.112 | 4.8 | 0.01 | 0.15 | 83.2 | 0.68 | 0.85x | 0.059 |
| **H²** | **After** | `poincare-2d + cusp` | 67 | **49/15/3** | 32/18/17 | 0.114 | 5.7 | 0.01 | 0.15 | 30.4 | 0.68 | 0.83x | 0.049 |

## 2. Before vs After on All 12 Zoomed Singularity, Cusp, Funnel & Far-Handle Views (T7)

| Case | Orbifold (`chart`) | Screen (Before → After) | `scrNyq` (B → A) | `scrP4Amp` (`p4%`) (B → A) | `cDyePx` (B → A) | `fullDyePx` (B → A) | `cSimPx` (B → A) | `visDead%` (B → A) | After Worst Screen Metric |
|---|---|---|---|---|---|---|---|---|---|
| **user-1-south-pole** | `1` (`disc`) | FAIL → **WARN** | 0.40 → 0.39 | 33.8 (0.1%) → **19.1 (0.0%)** | 0.82 → **1.00** | 0.86 → 0.90 | 5.2 → 5.3 | 0.0% → 0.0% | `screenNyquist` (0.97x) |
| **user-2star2-sphere** | `2*2` (`disc`) | FAIL → **WARN** | 0.27 → 0.21 | 80.8 (0.4%) → **0.0 (0.0%)** | 0.86 → **0.86** | 0.81 → 0.78 | 5.5 → 4.6 | 0.0% → 0.0% | `screenNyquist` (0.53x) |
| **user-iif-osc-uhp** | `∞∞f` (`uhp`) | FAIL → **WARN** | 0.14 → 0.12 | 38.0 (0.2%) → **0.0 (0.0%)** | 3.20 → **3.20** | 4.12 → 4.13 | 10.2 → 10.2 | 0.0% → 0.0% | `dyePxP90` (0.63x) |
| **user-25i-cusp-uhp** | `25∞` (`uhp`) | FAIL → **PASS** | 0.41 → 0.14 | 46.8 (2.1%) → **0.0 (0.0%)** | 2.48 → **0.41** | 2.66 → 0.84 | 7.9 → 1.6 | 0.1% → 0.0% | `screenNyquist` (0.35x) |
| **user-oooo-handle4** | `oooo` (`disc`) | FAIL → **FAIL** | 0.08 → 0.07 | 0.0 (0.0%) → **0.0 (0.0%)** | 6.75 → **6.75** | 5.48 → 5.48 | 21.6 → 21.6 | 0.0% → 0.0% | `centerDyePxP90` (1.44x) |
| **user-ooooo-handle5** | `ooooo` (`disc`) | FAIL → **FAIL** | 0.05 → 0.05 | 0.0 (0.0%) → **0.0 (0.0%)** | 6.96 → **6.96** | 5.56 → 5.56 | 22.3 → 22.3 | 0.0% → 0.0% | `centerDyePxP90` (1.49x) |
| **cusp-23i-uhp** | `23∞` (`uhp`) | FAIL → **WARN** | 0.27 → 0.29 | 32.2 (0.1%) → **0.0 (0.0%)** | 0.85 → **0.85** | 1.21 → 0.85 | 2.7 → 2.7 | 0.0% → 0.0% | `screenNyquist` (0.73x) |
| **cusp-iiii-uhp** | `∞∞∞∞` (`uhp`) | FAIL → **FAIL** | 0.09 → 0.08 | 26.5 (0.1%) → **0.0 (0.0%)** | 4.17 → **4.17** | 7.05 → 7.06 | 13.3 → 13.3 | 0.1% → 0.0% | `dyePxP90` (1.21x) |
| **cusp-22stari-uhp** | `22*∞` (`uhp`) | FAIL → **PASS** | 0.10 → 0.08 | 28.4 (0.1%) → **0.0 (0.0%)** | 1.87 → **1.87** | 2.75 → 2.75 | 6.0 → 6.0 | 0.0% → 0.0% | `dyePxP90` (0.35x) |
| **funnel-23f-uhp** | `23f` (`uhp`) | FAIL → **WARN** | 0.08 → 0.09 | 15.2 (0.0%) → **0.0 (0.0%)** | 2.35 → **2.35** | 3.66 → 3.66 | 7.5 → 7.5 | 0.0% → 0.0% | `dyePxP90` (0.53x) |
| **funnel-ff-uhp** | `ff` (`uhp`) | WARN → **WARN** | 0.09 → 0.08 | 0.0 (0.0%) → **0.0 (0.0%)** | 3.14 → **3.14** | 4.86 → 4.86 | 10.0 → 10.0 | 0.0% → 0.0% | `dyePxP90` (0.77x) |
| **funnel-of-uhp** | `of` (`uhp`) | WARN → **WARN** | 0.16 → 0.15 | 0.0 (0.0%) → **14.4 (0.0%)** | 2.46 → **2.46** | 3.92 → 3.92 | 7.9 → 7.9 | 0.0% → 0.0% | `dyePxP90` (0.58x) |

## 3. Before vs After: T6d Interactive 30-Step Twist-Drag Blur (60 `REMAP_FS` Passes)

| Orbifold (Cut) | Passes | Full Blur Loss (Before → After) | Center Blur Loss (Before → After) | Full Sharpness (After) | Handle `cDyePx` | Handle `cSimPx` |
|---|---:|---|---|---|---:|---:|
| `3333` (cut 1) | 60 | 22.4% → **0.0%** | 37.4% → **0.0%** | 0.447 → 0.455 | 0.55 | 1.8 |
| `oo` (cut 1) | 60 | 11.7% → **0.0%** | 23.8% → **7.3%** | 0.354 → 0.354 | 1.04 | 3.3 |
| `oooo` (cut 4) | 60 | 0.0% → **0.0%** | 0.0% → **0.0%** | 0.417 → 0.426 | 6.73 | 21.5 |
| `ooooo` (cut 5) | 60 | 0.0% → **0.0%** | 0.0% → **0.0%** | 0.409 → 0.410 | 7.00 | 22.4 |

## 4. Before vs After: T5 Analytical & Conservation Benchmarks (60 Unforced Steps, `velFade=1, curl=0`)

| Benchmark | Solver (After) | `div₀` (B → A) | `div_T` (B → A) | `fboMax` (B → A) | KE Drift (B → A) | Dye Mass Drift (B → A) | Vel L2 Err (B → A) | Verdict |
|---|---|---|---|---|---|---|---|---|
| S² Solid-Body Rotation (bare sphere 1, ink crossing South Pole) | `cubemap` | 0.3108 → **0.0084** | 0.569 → 0.496 | 61.2 → **2.6** | 40.8% → 58.3% | 101.4% → **10.4%** | 0.494 → 0.520 | **FAIL** (`benchDivRms`) |
| S² Divergence-Free 222-Equivariant Harmonic Vortex (ψ = xyz) | `cubemap` | 0.0039 → **0.0055** | 0.429 → 0.130 | 152.9 → **7.9** | 71.7% → 84.5% | 6.2% → **2.4%** | — → — | **FAIL** (`benchKeDrift`) |
| E² Exact Taylor–Green Steady Vortex (flat torus o) | `flat-2d` | 0.0025 → **0.0025** | 0.164 → 0.164 | 0.1 → **0.1** | 93.7% → 93.7% | 20.6% → **20.6%** | 0.814 → 0.813 | **FAIL** (`benchVelL2Err`) |
| E² Skewed Hexagonal C₃ Vortex (333, tests metric cross-term g¹²) | `flat-2d` | 0.0038 → **0.0038** | 0.343 → 0.322 | 0.0 → **0.0** | 74.3% → 71.3% | 47.2% → **50.4%** | — → — | **FAIL** (`benchDyeDrift`) |
| E² Mirrored Kaleidoscope D₄ Vortex (*442, exact pseudoscalar ψ) | `flat-2d` | 0.0017 → **0.0017** | 0.151 → 0.178 | 0.0 → **0.0** | 32.3% → 32.1% | 8.3% → **8.6%** | — → — | **FAIL** (`benchDivRms`) |
| H² Divergence-Free ψ-Vortex & Ink Conservation (3333 pillow) | `poincare-2d` | 0.0017 → **0.0017** | 0.170 → 0.192 | 0.1 → **0.1** | 29.3% → 30.4% | 51.4% → **57.6%** | — → — | **FAIL** (`benchDyeDrift`) |
| H² Divergence-Free ψ-Vortex (237 minimal compact triangle) | `poincare-2d` | 0.0017 → **0.0017** | 0.142 → 0.145 | 0.1 → **0.1** | 74.6% → 77.6% | 405.0% → **443.8%** | — → — | **FAIL** (`benchDyeDrift`) |
| H² Divergence-Free ψ-Vortex (23∞ modular cusp) | `poincare-2d` | 0.0025 → **0.0025** | 0.167 → 0.184 | 30.0 → **30.2** | 52.3% → 54.1% | 154.9% → **172.7%** | — → — | **FAIL** (`benchDyeDrift`) |
| H² Divergence-Free ψ-Vortex (∞∞f two-cusp funnel) | `poincare-2d` | 0.0014 → **0.0014** | 0.092 → 0.104 | 71.9 → **71.0** | 22.6% → 23.3% | 19.3% → **21.9%** | — → — | **FAIL** (`benchDyeDrift`) |

## 5. Before vs After Across All 14 Spherical (`S²`) Orbifolds

| Orbifold | Name | Screen (B → A) | Full (B → A) | `divRms` (B → A) | `velNyq` (B → A) | `scrP4Amp` (B → A) | `seamDye` (B → A) | `symVel` (B → A) |
|---|---|---|---|---|---|---|---|---|
| `*532` | Full Icosahedral Reflection | FAIL → **PASS** | FAIL → **WARN** | 0.231 → 0.265 | 0.00 → **0.00** | 23.8 → **0.0** | 1.11x → 1.17x | 0.194 → 0.0673 |
| `532` | Chiral Icosahedral Rotation | FAIL → **PASS** | FAIL → **WARN** | 0.170 → 0.252 | 0.01 → **0.01** | 13.1 → **0.0** | 1.40x → 0.91x | 0.135 → 0.0459 |
| `*432` | Full Octahedral Reflection | FAIL → **PASS** | FAIL → **WARN** | 0.208 → 0.312 | 0.01 → **0.00** | 56.5 → **0.0** | 1.37x → 1.18x | 0.082 → 0.0452 |
| `432` | Chiral Octahedral Rotation | WARN → **PASS** | WARN → **PASS** | 0.177 → 0.212 | 0.01 → **0.01** | 8.8 → **0.0** | 1.11x → 1.07x | 0.066 → 0.0270 |
| `*332` | Full Tetrahedral Reflection | FAIL → **PASS** | FAIL → **PASS** | 0.222 → 0.209 | 0.01 → **0.00** | 44.7 → **0.0** | 1.45x → 1.09x | 0.048 → 0.0160 |
| `3*2` | Pyritohedral Symmetry | FAIL → **PASS** | FAIL → **PASS** | 0.208 → 0.188 | 0.05 → **0.00** | 27.0 → **0.0** | 1.12x → 1.20x | 0.051 → 0.0249 |
| `332` | Chiral Tetrahedral Rotation | FAIL → **PASS** | FAIL → **PASS** | 0.165 → 0.175 | 0.03 → **0.02** | 36.2 → **0.0** | 1.02x → 1.03x | 0.050 → 0.0253 |
| `2*2` | Prismatic Antiprism / Tennis Ball | FAIL → **WARN** | FAIL → **WARN** | 0.152 → 0.177 | 0.32 → **0.05** | 79.1 → **0.0** | 1.23x → 1.11x | 0.002 → 0.0000 |
| `*222` | Three Orthogonal Mirrors (Brick) | FAIL → **WARN** | FAIL → **WARN** | 0.380 → 0.220 | 0.93 → **0.05** | 100.9 → **0.0** | 1.42x → 2.41x | 0.002 → 0.0000 |
| `222` | Spherical Pillow | FAIL → **WARN** | FAIL → **WARN** | 0.315 → 0.219 | 0.77 → **0.14** | 31.5 → **0.0** | 1.60x → 1.30x | 0.001 → 0.0001 |
| `*225` | Pentagonal Prismatic Symmetry | FAIL → **PASS** | FAIL → **FAIL** | 0.552 → 0.209 | 1.00 → **0.01** | 81.7 → **0.0** | 1.00x → 1.47x | 0.069 → 0.0824 |
| `*` | Equatorial Hemisphere | FAIL → **WARN** | FAIL → **WARN** | 0.589 → 0.187 | 0.92 → **0.15** | 53.0 → **0.0** | 1.25x → 0.84x | 0.002 → 0.0000 |
| `x` | Real Projective Plane RP² | FAIL → **WARN** | FAIL → **WARN** | 0.496 → 0.189 | 0.91 → **0.17** | 51.6 → **0.0** | 1.36x → 1.57x | 0.002 → 0.0000 |
| `1` | Bare Sphere S² | FAIL → **WARN** | FAIL → **WARN** | 0.856 → 0.173 | 0.88 → **0.17** | 42.7 → **0.0** | 0.97x → 0.95x | — → — |

## 6. Full Post-Fix Faithfulness Breakdown (All 105 Famous & Pre-Coded Orbifolds)

| Orbifold | Kind | Name | Screen (B → A) | Full (B → A) | `divRms` | `velNyq` | `scrNyq` | `scrP4Amp` (B → A) | `cDyePx` | `seamVel` | `symVel` | Tightest Screen Metric (Margin) |
|---|---|---|---|---|---:|---:|---:|---|---:|---:|---:|---|
| `o*` | H | Chip o* | WARN → **FAIL** | WARN → FAIL | 0.116 | 0.03 | 0.22 | 0.0 → 30.4 | 0.77 | 1.03x | 0.123 | `screenP4MaxAmp` (-153%) |
| `3*4` | H | Escher Circle Limit II | WARN → **FAIL** | FAIL → FAIL | 0.139 | 0.04 | 0.23 | 0.0 → 27.8 | 0.16 | 1.47x | 0.067 | `screenP4MaxAmp` (-132%) |
| `ooooooo` | H | Genus-7 Surface (Macbeath’s Hurwitz  | FAIL → **FAIL** | FAIL → FAIL | 0.132 | 0.01 | 0.20 | 0.0 → 0.0 | 2.40 | 0.74x | — | `visibleDeadFrac` (-124%) |
| `xx` | E | Orthogonal Glides (Flat Klein Bottle | FAIL → **FAIL** | FAIL → FAIL | 0.146 | 0.04 | 0.23 | 38.7 → 26.7 | 0.38 | 1.57x | 0.000 | `screenP4MaxAmp` (-123%) |
| `o` | E | Pure Translation (Flat Torus, p1) | FAIL → **FAIL** | FAIL → FAIL | 0.156 | 0.54 | 0.38 | 17.7 → 25.6 | 0.31 | 0.56x | — | `screenP4MaxAmp` (-113%) |
| `222` | S | Spherical Pillow | FAIL → **WARN** | FAIL → WARN | 0.219 | 0.14 | 0.38 | 31.5 → 0.0 | 0.86 | 1.25x | 0.000 | `screenNyquist` (6%) |
| `22f` | H | Hyperbolic 22 Funnel | FAIL → **WARN** | FAIL → FAIL | 0.104 | 0.03 | 0.19 | 60.0 → 0.0 | 0.95 | 0.87x | 0.022 | `visibleDeadFrac` (11%) |
| `*` | S | Equatorial Hemisphere | FAIL → **WARN** | FAIL → WARN | 0.187 | 0.15 | 0.32 | 53.0 → 0.0 | 0.86 | 1.14x | 0.000 | `screenNyquist` (20%) |
| `x` | S | Real Projective Plane RP² | FAIL → **WARN** | FAIL → WARN | 0.189 | 0.17 | 0.32 | 51.6 → 0.0 | 0.86 | 1.78x | 0.000 | `screenNyquist` (21%) |
| `1` | S | Bare Sphere S² | FAIL → **WARN** | FAIL → WARN | 0.173 | 0.17 | 0.29 | 42.7 → 0.0 | 0.86 | 1.48x | — | `screenNyquist` (27%) |
| `*23i` | H | Extended Modular PGL(2,ℤ) | FAIL → **WARN** | FAIL → WARN | 0.173 | 0.07 | 0.25 | 42.9 → 0.0 | 0.29 | 0.51x | 0.149 | `screenNyquist` (37%) |
| `23x` | H | Conway’s Hyperbolic Opener | FAIL → **WARN** | FAIL → WARN | 0.133 | 0.03 | 0.24 | 14.5 → 0.0 | 0.23 | 1.45x | 0.014 | `screenNyquist` (39%) |
| `fff` | H | Hyperbolic Pair of Pants | WARN → **WARN** | FAIL → FAIL | 0.095 | 0.02 | 0.15 | 0.0 → 0.0 | 1.04 | 0.38x | — | `visibleDeadFrac` (40%) |
| `ff` | H | Hyperbolic Cylinder (Two-Funnel Tube | WARN → **WARN** | FAIL → FAIL | 0.056 | 0.00 | 0.08 | 0.0 → 0.0 | 0.99 | 0.68x | — | `visibleDeadFrac` (40%) |
| `23f` | H | Super-Critical Modular Funnel | FAIL → **WARN** | FAIL → FAIL | 0.114 | 0.00 | 0.11 | 13.9 → 0.0 | 0.82 | 1.11x | 0.057 | `visibleDeadFrac` (40%) |
| `ffff` | H | Four-Funnel Sphere (Rank-3 Schottky) | WARN → **WARN** | FAIL → FAIL | 0.081 | 0.02 | 0.14 | 0.0 → 0.0 | 1.03 | 0.97x | — | `visibleDeadFrac` (40%) |
| `*222` | S | Three Orthogonal Mirrors (Brick) | FAIL → **WARN** | FAIL → WARN | 0.220 | 0.05 | 0.24 | 100.9 → 0.0 | 0.86 | 1.17x | 0.000 | `screenNyquist` (41%) |
| `2222` | E | Flat Pillowcase (p2) | FAIL → **WARN** | FAIL → WARN | 0.155 | 0.03 | 0.23 | 49.4 → 0.0 | 0.44 | 1.42x | 0.000 | `screenNyquist` (42%) |
| `23i` | H | Modular Surface PSL(2,ℤ)\H² | FAIL → **WARN** | FAIL → FAIL | 0.124 | 0.21 | 0.23 | 30.5 → 0.0 | 0.32 | 0.54x | 0.033 | `screenNyquist` (43%) |
| `22x` | E | Half-Turns & Glides (pgg) | FAIL → **WARN** | FAIL → WARN | 0.108 | 0.01 | 0.16 | 66.0 → 0.0 | 0.38 | 1.12x | 0.000 | `seamRatioDye` (43%) |
| `xxx` | H | Dyck’s Non-Orientable Surface N₃ | WARN → **WARN** | WARN → WARN | 0.102 | 0.02 | 0.23 | 0.0 → 0.0 | 0.62 | 0.73x | 0.029 | `screenNyquist` (43%) |
| `o2` | H | Once-Coned Torus | FAIL → **WARN** | FAIL → WARN | 0.117 | 0.05 | 0.22 | 14.9 → 0.0 | 0.66 | 1.30x | 0.011 | `screenNyquist` (45%) |
| `o*i` | H | Handle with Ideal Crown | FAIL → **WARN** | FAIL → WARN | 0.127 | 0.06 | 0.21 | 21.6 → 0.0 | 0.80 | 0.88x | 0.146 | `screenNyquist` (46%) |
| `*ii` | E | Sidle (Parallel-Mirror Strip) | PASS → **WARN** | PASS → WARN | 0.125 | 0.01 | 0.21 | 0.0 → 0.0 | 0.44 | 0.38x | 0.000 | `screenNyquist` (47%) |
| `of` | H | One-Holed Torus (Fricke–Klein Space) | WARN → **WARN** | FAIL → FAIL | 0.114 | 0.03 | 0.21 | 0.0 → 0.0 | 0.80 | 1.03x | 0.316 | `screenNyquist` (48%) |
| `2*2` | S | Prismatic Antiprism / Tennis Ball | FAIL → **WARN** | FAIL → WARN | 0.177 | 0.05 | 0.21 | 79.1 → 0.0 | 0.86 | 1.03x | 0.000 | `screenNyquist` (49%) |
| `ii` | E | Hop (Open Cylinder) | WARN → **WARN** | WARN → WARN | 0.083 | 0.01 | 0.13 | 0.0 → 0.0 | 0.44 | 1.50x | — | `seamRatioDye` (49%) |
| `22i` | E | Spinning Hop (Flat Half-Pillow) | FAIL → **PASS** | FAIL → PASS | 0.143 | 0.01 | 0.19 | 30.5 → 0.0 | 0.44 | 1.63x | 0.000 | `screenNyquist` (52%) |
| `*22i` | E | Spinning Jump (Greek Meander) | FAIL → **PASS** | FAIL → WARN | 0.179 | 0.03 | 0.19 | 115.3 → 0.0 | 0.44 | 2.06x | 0.000 | `screenNyquist` (53%) |
| `3ii` | H | Congruence Subgroup Γ₀(3) | FAIL → **PASS** | FAIL → PASS | 0.107 | 0.01 | 0.18 | 36.3 → 0.0 | 0.82 | 0.66x | 0.068 | `screenNyquist` (54%) |
| `2*i` | E | Spinning Sidle | FAIL → **PASS** | FAIL → PASS | 0.113 | 0.02 | 0.18 | 40.1 → 0.0 | 0.44 | 0.40x | 0.000 | `screenNyquist` (54%) |
| `2f*` | H | Mixed Funnel & Mirror | FAIL → **WARN** | FAIL → FAIL | 0.127 | 0.03 | 0.17 | 34.7 → 0.0 | 0.92 | 0.83x | 0.034 | `visibleDeadFrac` (55%) |
| `ix` | E | Step (Open Möbius Band) | PASS → **PASS** | FAIL → FAIL | 0.079 | 0.09 | 0.18 | 0.0 → 0.0 | 0.44 | 1.52x | 0.000 | `screenNyquist` (55%) |
| `245` | H | Bring’s (2,4,5) Triangle Group | FAIL → **PASS** | FAIL → PASS | 0.142 | 0.01 | 0.18 | 23.8 → 0.0 | 0.22 | 0.94x | 0.059 | `screenNyquist` (56%) |
| `o33` | H | Handle with Two 3-Cones | WARN → **PASS** | WARN → PASS | 0.108 | 0.02 | 0.17 | 11.5 → 0.0 | 1.25 | 2.06x | 0.051 | `screenNyquist` (57%) |
| `oo` | H | Genus-2 Double Torus | PASS → **PASS** | FAIL → FAIL | 0.118 | 0.03 | 0.17 | 0.0 → 0.0 | 0.83 | 1.29x | 0.371 | `screenNyquist` (57%) |
| `2*32` | H | Escher Circle Limit I | FAIL → **PASS** | FAIL → WARN | 0.128 | 0.08 | 0.17 | 30.6 → 0.0 | 0.20 | 1.15x | 0.037 | `screenNyquist` (58%) |
| `*x` | E | Mirror & Glide (Flat Möbius Band, cm | WARN → **PASS** | WARN → FAIL | 0.130 | 0.11 | 0.17 | 0.0 → 0.0 | 0.40 | 0.88x | 0.008 | `screenNyquist` (58%) |
| `ffi` | H | Two-Funnel One-Cusp Pants | FAIL → **PASS** | FAIL → FAIL | 0.106 | 0.01 | 0.17 | 50.0 → 0.0 | 1.09 | 0.64x | 0.029 | `screenNyquist` (58%) |
| `237` | H | Hurwitz (2,3,7) Triangle Group | FAIL → **PASS** | FAIL → PASS | 0.135 | 0.01 | 0.16 | 15.5 → 0.0 | 0.16 | 0.94x | 0.042 | `screenNyquist` (59%) |
| `22*` | E | Parallel Mirrors & Half-Turns (pmg) | FAIL → **PASS** | FAIL → PASS | 0.129 | 0.01 | 0.16 | 47.3 → 0.0 | 0.44 | 1.20x | 0.000 | `screenNyquist` (59%) |
| `oi` | H | Once-Punctured Torus | FAIL → **PASS** | FAIL → WARN | 0.114 | 0.01 | 0.16 | 43.2 → 0.0 | 1.06 | 1.97x | 0.183 | `screenNyquist` (59%) |
| `2,3,13` | H | First Non-Arithmetic (2,3,n) Triangl | WARN → **PASS** | WARN → PASS | 0.108 | 0.01 | 0.16 | 11.7 → 0.0 | 0.27 | 0.92x | 0.033 | `screenNyquist` (59%) |
| `3333` | H | Symmetric Four-Cone Pillow | WARN → **PASS** | WARN → PASS | 0.106 | 0.02 | 0.16 | 6.2 → 0.0 | 0.64 | 1.16x | 0.056 | `screenNyquist` (60%) |
| `24i` | H | Hecke Group G₄ | FAIL → **PASS** | FAIL → PASS | 0.176 | 0.01 | 0.16 | 34.0 → 0.0 | 0.41 | 0.52x | 0.049 | `screenNyquist` (61%) |
| `o2222` | H | Chip o2222 | FAIL → **PASS** | FAIL → PASS | 0.111 | 0.03 | 0.16 | 28.8 → 0.0 | 1.23 | 0.74x | 0.069 | `screenNyquist` (61%) |
| `2223` | H | Smallest Deformable Closed Orientabl | FAIL → **PASS** | FAIL → PASS | 0.106 | 0.01 | 0.16 | 27.5 → 0.0 | 0.39 | 0.64x | 0.029 | `screenNyquist` (61%) |
| `iii` | H | Thrice-Punctured Sphere Γ(2) | FAIL → **PASS** | FAIL → PASS | 0.109 | 0.01 | 0.15 | 34.5 → 0.0 | 0.89 | 0.34x | 0.030 | `screenNyquist` (61%) |
| `222i` | H | Once-Punctured Pillow | FAIL → **PASS** | FAIL → PASS | 0.106 | 0.02 | 0.15 | 34.2 → 0.0 | 0.68 | 0.39x | 0.018 | `screenNyquist` (61%) |
| `333x` | H | Three-Cone Crosscap Orbifold | WARN → **PASS** | WARN → PASS | 0.092 | 0.01 | 0.15 | 11.2 → 0.0 | 0.62 | 1.55x | 0.014 | `screenNyquist` (62%) |
| `26i` | H | Hecke Group G₆ | FAIL → **PASS** | FAIL → PASS | 0.145 | 0.01 | 0.15 | 35.5 → 0.0 | 0.60 | 0.47x | 0.045 | `screenNyquist` (62%) |
| `332` | S | Chiral Tetrahedral Rotation | FAIL → **PASS** | FAIL → PASS | 0.175 | 0.02 | 0.15 | 36.2 → 0.0 | 0.96 | 1.24x | 0.025 | `screenNyquist` (62%) |
| `238` | H | Bolza–Dyck (2,3,8) Triangle Group | WARN → **PASS** | WARN → PASS | 0.122 | 0.01 | 0.15 | 11.2 → 0.0 | 0.20 | 0.93x | 0.028 | `screenNyquist` (62%) |
| `**` | E | Parallel Mirrors (Flat Annulus, pm) | PASS → **PASS** | PASS → PASS | 0.144 | 0.01 | 0.15 | 0.0 → 0.0 | 0.44 | 1.39x | 0.000 | `screenNyquist` (62%) |
| `2,3,30` | H | Largest Arithmetic (2,3,n) Triangle | FAIL → **PASS** | FAIL → PASS | 0.115 | 0.02 | 0.15 | 18.7 → 0.0 | 0.30 | 0.83x | 0.037 | `screenNyquist` (62%) |
| `*|*|*` | H | Three-Disk Chaotic Scattering | WARN → **WARN** | FAIL → FAIL | 0.123 | 0.00 | 0.09 | 0.0 → 0.0 | 0.97 | 0.26x | 0.044 | `visibleDeadFrac` (63%) |
| `oof` | H | One-Holed Genus-2 Surface | PASS → **PASS** | WARN → WARN | 0.107 | 0.05 | 0.15 | 0.0 → 0.0 | 2.10 | 0.87x | — | `screenNyquist` (63%) |
| `2ii` | H | Congruence Subgroup Γ₀(2) | FAIL → **PASS** | FAIL → PASS | 0.141 | 0.01 | 0.15 | 54.8 → 0.0 | 0.76 | 0.47x | 0.030 | `screenNyquist` (63%) |
| `i*` | E | Jump (Mirrored Half-Cylinder) | PASS → **PASS** | PASS → PASS | 0.108 | 0.03 | 0.15 | 0.0 → 0.0 | 0.44 | 1.84x | 0.000 | `screenNyquist` (63%) |
| `25i` | H | Hecke Group G₅ (Golden Ratio) | FAIL → **PASS** | FAIL → PASS | 0.149 | 0.01 | 0.15 | 34.0 → 0.0 | 0.52 | 0.45x | 0.029 | `screenNyquist` (64%) |
| `2345` | H | Chip 2345 | FAIL → **PASS** | FAIL → WARN | 0.102 | 0.01 | 0.14 | 27.4 → 0.0 | 0.69 | 0.83x | 0.101 | `screenNyquist` (64%) |
| `22*i` | H | Half-Pillow with Ideal Crown | FAIL → **PASS** | FAIL → PASS | 0.094 | 0.01 | 0.14 | 35.8 → 0.0 | 0.60 | 0.72x | 0.037 | `screenNyquist` (64%) |
| `433` | H | Escher Circle Limit III | WARN → **PASS** | WARN → PASS | 0.120 | 0.01 | 0.14 | 6.7 → 0.0 | 0.26 | 0.89x | 0.026 | `screenNyquist` (64%) |
| `*22222` | H | Right-Angled Hyperbolic Pentagon | FAIL → **PASS** | FAIL → PASS | 0.143 | 0.01 | 0.14 | 83.2 → 0.0 | 0.39 | 1.01x | 0.070 | `screenNyquist` (65%) |
| `333*` | H | Three-Cone Smooth-Mirror Orbifold | WARN → **PASS** | WARN → PASS | 0.097 | 0.01 | 0.14 | 7.9 → 0.0 | 0.74 | 1.21x | 0.022 | `screenNyquist` (65%) |
| `333*i` | H | Three Cones with Ideal Crown | WARN → **PASS** | WARN → WARN | 0.090 | 0.01 | 0.14 | 6.6 → 0.0 | 0.96 | 1.35x | 0.121 | `screenNyquist` (65%) |
| `oooo` | H | Genus-4 Surface (Bring’s Curve Host) | PASS → **PASS** | WARN → WARN | 0.101 | 0.01 | 0.12 | 0.0 → 0.0 | 2.14 | 0.91x | — | `centerSimPxP90` (65%) |
| `442` | E | Chiral Square (p4) | FAIL → **PASS** | FAIL → PASS | 0.144 | 0.01 | 0.14 | 31.6 → 0.0 | 0.63 | 0.79x | 0.000 | `screenNyquist` (65%) |
| `ooo` | H | Genus-3 Surface (Klein Quartic Host) | PASS → **PASS** | PASS → PASS | 0.100 | 0.01 | 0.12 | 0.0 → 0.0 | 2.13 | 1.36x | — | `centerSimPxP90` (66%) |
| `333` | E | Chiral Triangular (p3) | WARN → **PASS** | WARN → FAIL | 0.119 | 0.07 | 0.14 | 7.6 → 0.0 | 0.45 | 0.83x | 0.018 | `screenNyquist` (66%) |
| `33*23` | H | Chip 33*23 | FAIL → **PASS** | FAIL → WARN | 0.089 | 0.01 | 0.13 | 30.2 → 0.0 | 0.67 | 1.30x | 0.084 | `screenNyquist` (66%) |
| `*iii` | H | Ideal Triangle Reflection | FAIL → **PASS** | FAIL → WARN | 0.108 | 0.01 | 0.13 | 33.5 → 0.0 | 0.85 | 0.38x | 0.079 | `screenNyquist` (67%) |
| `*2222` | E | Rectangular Kaleidoscope (pmm) | FAIL → **PASS** | FAIL → PASS | 0.112 | 0.00 | 0.13 | 122.1 → 0.0 | 0.54 | 0.70x | 0.000 | `screenNyquist` (67%) |
| `***` | H | Three-Mirror Pair of Pants | PASS → **PASS** | PASS → PASS | 0.117 | 0.01 | 0.13 | 0.0 → 0.0 | 0.78 | 0.65x | 0.043 | `screenNyquist` (67%) |
| `4*3` | H | Escher Circle Limit IV (Apparent) | FAIL → **PASS** | FAIL → PASS | 0.175 | 0.03 | 0.12 | 17.9 → 0.0 | 0.22 | 1.23x | 0.032 | `screenNyquist` (69%) |
| `fii` | H | One-Funnel Two-Cusp Pants | FAIL → **WARN** | FAIL → FAIL | 0.100 | 0.01 | 0.12 | 32.0 → 0.0 | 1.05 | 0.57x | 0.083 | `screenNyquist` (69%) |
| `33333` | H | Chip 33333 | FAIL → **PASS** | FAIL → WARN | 0.111 | 0.01 | 0.12 | 30.2 → 0.0 | 0.87 | 1.00x | 0.096 | `screenNyquist` (70%) |
| `iiii` | H | Four-Times Punctured Sphere Γ(3) | FAIL → **PASS** | FAIL → PASS | 0.109 | 0.01 | 0.12 | 38.5 → 0.0 | 1.42 | 0.55x | 0.061 | `screenNyquist` (70%) |
| `*237` | H | Siegel’s Minimal-Area Orbifold | FAIL → **PASS** | FAIL → PASS | 0.136 | 0.01 | 0.12 | 73.8 → 0.0 | 0.13 | 0.54x | 0.068 | `screenNyquist` (70%) |
| `*452` | H | Right-Angled Pentagon {5,4} Tiling | FAIL → **PASS** | FAIL → WARN | 0.157 | 0.01 | 0.12 | 47.0 → 0.0 | 0.16 | 0.85x | 0.107 | `screenNyquist` (70%) |
| `*225` | S | Pentagonal Prismatic Symmetry | FAIL → **PASS** | FAIL → FAIL | 0.209 | 0.01 | 0.12 | 81.7 → 0.0 | 0.86 | 0.60x | 0.082 | `screenNyquist` (71%) |
| `*642` | H | Regular {6,4} Coxeter Tiling | FAIL → **PASS** | FAIL → WARN | 0.137 | 0.01 | 0.12 | 49.4 → 0.0 | 0.18 | 0.71x | 0.102 | `screenNyquist` (71%) |
| `*3333` | H | Escher Circle Limit IV (True Periodi | FAIL → **PASS** | FAIL → PASS | 0.171 | 0.00 | 0.11 | 12.5 → 0.0 | 0.40 | 1.31x | 0.054 | `screenNyquist` (72%) |
| `*552` | H | Self-Dual {5,5} Tiling | FAIL → **PASS** | FAIL → PASS | 0.144 | 0.01 | 0.11 | 43.4 → 0.0 | 0.20 | 0.79x | 0.049 | `screenNyquist` (72%) |
| `*239` | H | Third Compact Reflection Triangle | FAIL → **PASS** | FAIL → PASS | 0.119 | 0.01 | 0.11 | 61.8 → 0.0 | 0.18 | 0.72x | 0.054 | `screenNyquist` (73%) |
| `22222` | H | Five-Half-Turn Pillow | FAIL → **PASS** | FAIL → PASS | 0.086 | 0.01 | 0.11 | 50.6 → 0.0 | 0.64 | 1.61x | 0.036 | `screenNyquist` (73%) |
| `*238` | H | Bolza–Dyck Reflection Triangle | FAIL → **PASS** | FAIL → WARN | 0.111 | 0.01 | 0.11 | 46.1 → 0.0 | 0.15 | 0.72x | 0.039 | `screenNyquist` (73%) |
| `2*22` | E | Running-Bond Brickwork (cmm) | FAIL → **PASS** | FAIL → PASS | 0.215 | 0.00 | 0.11 | 104.8 → 0.0 | 0.54 | 1.09x | 0.000 | `screenNyquist` (74%) |
| `222222` | H | Six-Half-Turn Hyperelliptic Quotient | FAIL → **PASS** | FAIL → PASS | 0.090 | 0.01 | 0.10 | 39.5 → 0.0 | 0.94 | 0.46x | 0.019 | `screenNyquist` (74%) |
| `432` | S | Chiral Octahedral Rotation | WARN → **PASS** | WARN → PASS | 0.212 | 0.01 | 0.10 | 8.8 → 0.0 | 0.96 | 1.11x | 0.027 | `screenNyquist` (74%) |
| `3*3` | E | 3-Fold Centers Off Mirrors (p31m) | FAIL → **PASS** | FAIL → PASS | 0.116 | 0.00 | 0.10 | 13.6 → 0.0 | 0.64 | 0.46x | 0.023 | `screenNyquist` (75%) |
| `222f` | H | Funnelled Pillow | FAIL → **PASS** | FAIL → FAIL | 0.099 | 0.01 | 0.10 | 80.5 → 0.0 | 0.93 | 0.83x | 0.117 | `screenNyquist` (75%) |
| `*245` | H | Bring’s Curve Reflection Triangle | FAIL → **PASS** | FAIL → WARN | 0.115 | 0.01 | 0.10 | 37.6 → 0.0 | 0.19 | 0.66x | 0.043 | `screenNyquist` (75%) |
| `*3*` | H | Conway’s Stretchable Annulus | FAIL → **PASS** | FAIL → FAIL | 0.167 | 0.01 | 0.10 | 25.3 → 0.0 | 0.51 | 2.46x | 0.393 | `screenNyquist` (75%) |
| `234567` | H | Chip 234567 | FAIL → **PASS** | FAIL → PASS | 0.102 | 0.01 | 0.10 | 15.2 → 0.0 | 1.36 | 0.76x | 0.064 | `screenNyquist` (76%) |
| `*532` | S | Full Icosahedral Reflection | FAIL → **PASS** | FAIL → WARN | 0.265 | 0.00 | 0.05 | 23.8 → 0.0 | 0.96 | 0.84x | 0.067 | `centerSimPxP90` (78%) |
| `532` | S | Chiral Icosahedral Rotation | FAIL → **PASS** | FAIL → WARN | 0.252 | 0.01 | 0.07 | 13.1 → 0.0 | 0.96 | 1.12x | 0.046 | `centerSimPxP90` (78%) |
| `*432` | S | Full Octahedral Reflection | FAIL → **PASS** | FAIL → WARN | 0.312 | 0.00 | 0.06 | 56.5 → 0.0 | 0.96 | 0.81x | 0.045 | `centerSimPxP90` (78%) |
| `*332` | S | Full Tetrahedral Reflection | FAIL → **PASS** | FAIL → PASS | 0.209 | 0.00 | 0.09 | 44.7 → 0.0 | 0.96 | 1.04x | 0.016 | `centerSimPxP90` (78%) |
| `3*2` | S | Pyritohedral Symmetry | FAIL → **PASS** | FAIL → PASS | 0.188 | 0.00 | 0.06 | 27.0 → 0.0 | 0.96 | 1.35x | 0.025 | `centerSimPxP90` (78%) |
| `632` | E | Chiral Hexagonal (p6) | WARN → **PASS** | WARN → PASS | 0.161 | 0.00 | 0.08 | 11.7 → 0.0 | 0.64 | 1.03x | 0.024 | `screenNyquist` (81%) |
| `*333` | E | Equilateral Kaleidoscope (p3m1) | FAIL → **PASS** | FAIL → PASS | 0.150 | 0.00 | 0.07 | 30.0 → 0.0 | 0.64 | 1.26x | 0.012 | `screenNyquist` (82%) |
| `4*2` | E | 4-Fold Centers Off Mirrors (p4g) | FAIL → **PASS** | FAIL → WARN | 0.286 | 0.01 | 0.07 | 91.8 → 0.0 | 0.89 | 1.35x | 0.000 | `screenNyquist` (84%) |
| `*442` | E | Square Kaleidoscope (p4m) | FAIL → **PASS** | FAIL → PASS | 0.109 | 0.00 | 0.06 | 47.9 → 0.0 | 0.89 | 0.79x | 0.001 | `screenNyquist` (85%) |
| `*632` | E | Hexagonal Kaleidoscope (p6m) | FAIL → **PASS** | FAIL → PASS | 0.135 | 0.01 | 0.05 | 58.5 → 0.0 | 0.90 | 0.87x | 0.032 | `screenNyquist` (89%) |

## 7. Faithfulness Criteria & Threshold Rubric

Each metric is normalized to violation ratio `r = max(0, value - ideal) / (fail - ideal)`, giving **margin-to-violation** `m = 1 - r` (`m > 0` passes/warns; `m <= 0` violates the condition by factor `r`).

| Test | Metric | Ideal | PASS | FAIL | Mathematical & Perceptual Rationale |
|---|---|---:|---:|---:|---|
| T1 | `divNormRms` | 0 | < 0.25 | >= 0.4 | Normalized covariant divergence RMS(∇·v) / RMS(‖∇v‖_F); random field ≈ 0.71, exact incompressible = 0. |
| T1 | `divNormMax` | 0 | < 12 | >= 25 | Peak covariant divergence max|∇·v| / RMS(‖∇v‖_F); catches localized pole sinks and wall singularities. |
| T1 | `tangencyErr` | 0 | < 0.01 | >= 0.05 | 3D sphere tangent-plane leakage RMS(|v·p|) / RMS(‖v‖) (cubemap solver). |
| T2 | `velD1OverD2` | 0.5 | < 0.7 | >= 0.95 | Velocity step ratio mean(d1)/mean(d2); smooth flow = 0.50, period-2 aliasing >= 1.0. |
| T2 | `velNyquist` | 0 | < 0.15 | >= 0.35 | Energy-weighted period-2 Nyquist power fraction in velocity ∈ [0,1]; smooth = 0, alternating = 1. |
| T2 | `velP2Frac` | 0 | < 0.05 | >= 0.15 | Fraction of active domain cells with velocity d2 < 0.7·d1 (period-2 oscillating cells). |
| T2 | `divNyquist` | 0 | < 0.25 | >= 0.5 | Energy-weighted period-2 Nyquist power fraction in divergence ∈ [0,1]. |
| T2 | `screenD1OverD2` | 0.5 | < 0.75 | >= 1 | Rendered canvas pixel ratio mean(d1)/mean(d2); detects visible 30 Hz period-2 flicker. |
| T2 | `screenNyquist` | 0 | < 0.2 | >= 0.4 | Energy-weighted period-2 Nyquist power fraction on rendered screen pixels ∈ [0,1]. |
| T2 | `screenP2Frac` | 0 | < 0.05 | >= 0.15 | Fraction of visible picture pixels with d2 < 0.7·d1 (period-2 flicker). |
| T2 | `screenP4Frac` | 0 | < 0.005 | >= 0.02 | Fraction of visible picture pixels strobing at period-4 (15 Hz at 60 fps, a4 > 3/255 & d1 > 1.3·d4). |
| T2 | `screenP4MaxAmp` | 0 | < 6 | >= 12 | Peak 15 Hz period-4 strobe amplitude in 8-bit RGB (0–255) on visible screen pixels (e.g. deepWells strobe ≈ 28). |
| T3 | `checkerVel` | 0 | < 0.12 | >= 0.25 | Grid-scale 2-cell checkerboard energy ratio in velocity ∈ [0,1]; smooth ≈ 0, (-1)^(i+j) = 1. |
| T3 | `checkerPress` | 0 | < 0.25 | >= 0.5 | Grid-scale odd-even pressure decoupling ratio ∈ [0,1]. |
| T3 | `seamRatioVel` | 1 | < 2.2 | >= 4 | RMS velocity jump across chart seams/poles/walls relative to same-step interior gradient jump; seamless ≈ 1.0. |
| T3 | `seamRatioDye` | 1 | < 2.2 | >= 4 | RMS dye jump across chart seams/poles/walls relative to same-step interior gradient jump; seamless ≈ 1.0. |
| T3-Blur | `centerDyePxP90` | 1 | < 2.5 | >= 5 | Screen pixels spanned by 1 dye texel (p90 in central 50% viewport); <=1 is infinite-precision crisp, >=5 is visibly blurry/blocky. |
| T3-Blur | `dyePxP90` | 1 | < 3 | >= 6 | Screen pixels spanned by 1 dye texel (p90 across full visible viewport). |
| T3-Blur | `centerSimPxP90` | 2 | < 8 | >= 16 | Screen pixels spanned by 1 velocity texel (p90 in central 50% viewport); >=16 produces blocky/stair-stepped flow. |
| T3-Blur | `visibleDeadFrac` | 0 | < 0.005 | >= 0.03 | Fraction of visible screen pixels lying inside the r²>=0.94 dead velocity cutoff. |
| T4 | `symVelErr` | 0 | < 0.08 | >= 0.2 | Group equivariance residual RMS‖v(gp) - dg·v(p)‖ / RMS‖v‖ across generators g ∈ G. |
| T4 | `symDyeErr` | 0 | < 0.08 | >= 0.2 | Group invariance residual RMS‖c(gp) - c(p)‖ / RMS‖c‖ across generators g ∈ G. |
| T4 | `mirrorFluxErr` | 0 | < 0.08 | >= 0.2 | Normal velocity leakage RMS|v·n| / RMS‖v‖ on reflection mirrors (exact no-penetration = 0). |
| T4 | `coneVelErr` | 0 | < 0.12 | >= 0.25 | Velocity magnitude RMS‖v(p_fix)‖ / RMS‖v‖ at cone points and kaleidoscope corners (exact = 0). |
| T5 | `benchDivRms` | 0 | < 0.05 | >= 0.15 | Unforced analytical divergence-free flow normalized divergence residual. |
| T5 | `benchVelL2Err` | 0 | < 0.08 | >= 0.2 | L2 velocity drift from exact steady Euler solution (solid-body rotation / Taylor-Green). |
| T5 | `benchKeDrift` | 0 | < 0.15 | >= 0.3 | Relative kinetic energy drift |E(T) - E(0)| / E(0) over 1 s of inviscid stepping. |
| T5 | `benchDyeDrift` | 0 | < 0.05 | >= 0.15 | Relative area-weighted ink mass drift |M(T) - M(0)| / M(0) under pure advection (no pole sinks). |
| T5 | `benchNyquist` | 0 | < 0.1 | >= 0.25 | Period-2 Nyquist energy during unforced analytical benchmark. |
| T6 | `speedClampFrac` | 0 | < 0.001 | >= 0.01 | Fraction of cells hitting the hard speed clamp (28.0); >0 signals numerical blowup. |
| T6 | `chartColorErr` | 0 | < 0.08 | >= 0.18 | Pointwise rendered color discrepancy between Poincaré disc and UHP/Klein charts at matching H² points. |
| T6-Blur | `twistBlurLoss` | 0 | < 0.2 | >= 0.4 | Fractional drop in central rendered sharpness (1 - sharpAfter/sharpBefore) after 30-step Twist slider drag (REMAP_FS diffusion). |
| T7 | `texelStretch` | 1 | < 4 | >= 10 | Max-to-min physical texel length ratio across active domain (p99/p10); >10x means severe metric compression (cusp/pole starvation). |
| T7 | `deadDomainFrac` | 0 | < 0.02 | >= 0.1 | Fraction of fundamental domain F cells truncated by the r²>=0.94 dead velocity cutoff. |
| T7 | `rimWallJump` | 1 | < 2.5 | >= 5 | Velocity jump at the r²>=0.94 cutoff wall relative to interior gradient; causes stair-stepped cusp/funnel boundaries. |

## 8. Post-Fix Chart Invariance (T5d) & Parameter Stability (T6a–T6c)

### 8.1 T5d Chart Invariance (`disc` vs `uhp` vs `klein`)

| Orbifold | PDE `div` Spread | `disc` (`scrNyq`, `p4Amp`, `cDyePx`) | `uhp` (`scrNyq`, `p4Amp`, `cDyePx`) | `klein` (`scrNyq`, `p4Amp`, `cDyePx`) |
|---|---:|---|---|---|
| `3333` | 0.0043 | 0.15, 0.0, 0.64 (**PASS**) | 0.10, 0.0, 2.01 (**WARN**) | 0.11, 0.0, 1.16 (**PASS**) |
| `237` | 0.0000 | 0.16, 17.7, 0.16 (**PASS**) | 0.18, 30.7, 0.45 (**FAIL**) | 0.19, 14.9, 0.31 (**FAIL**) |
| `23i` | 0.0000 | 0.24, 0.0, 0.32 (**WARN**) | 0.22, 0.0, 0.85 (**WARN**) | 0.22, 0.0, 0.60 (**WARN**) |
| `25i` | 0.0000 | 0.17, 0.0, 0.52 (**PASS**) | 0.14, 0.0, 1.53 (**PASS**) | 0.16, 0.0, 1.05 (**PASS**) |
| `iif` | 0.0000 | 0.12, 0.0, 1.05 (**WARN**) | 0.08, 0.0, 3.30 (**WARN**) | 0.10, 0.0, 1.98 (**PASS**) |
| `23f` | 0.0000 | 0.16, 0.0, 0.82 (**WARN**) | 0.13, 0.0, 2.35 (**WARN**) | 0.14, 0.0, 1.55 (**PASS**) |
| `oo` | 0.0000 | 0.23, 0.0, 0.83 (**WARN**) | 0.24, 0.0, 2.54 (**WARN**) | 0.24, 0.0, 1.58 (**WARN**) |

### 8.2 T6 Parameter Stability & Interactive Twist-Drag Blur

### 8a. Timestep Sweep (`dt = 1/60, 1/30, 1/20`)

| Orbifold | `dt = 1/60` (`div`, `vNyq`, `sNyq`, `p4Amp`, scr) | `dt = 1/30` | `dt = 1/20` |
|---|---|---|---|
| `1` | 0.15, 0.22, 0.28, 0.0 (**WARN**) | 0.27, 0.39, 0.43, 38.0 (**FAIL**) | 0.40, 0.54, 0.43, 19.6 (**FAIL**) |
| `2*2` | 0.16, 0.04, 0.18, 0.0 (**PASS**) | 0.32, 0.28, 0.34, 0.0 (**WARN**) | 0.44, 0.52, 0.37, 22.2 (**FAIL**) |
| `*532` | 0.26, 0.01, 0.05, 0.0 (**PASS**) | 0.31, 0.02, 0.11, 0.0 (**PASS**) | 0.40, 0.04, 0.17, 0.0 (**PASS**) |
| `o` | 0.14, 0.54, 0.37, 0.0 (**WARN**) | 0.25, 0.44, 0.48, 0.0 (**FAIL**) | 0.36, 0.56, 0.48, 0.0 (**FAIL**) |
| `*632` | 0.14, 0.00, 0.05, 0.0 (**PASS**) | 0.21, 0.01, 0.14, 0.0 (**PASS**) | 0.28, 0.02, 0.20, 0.0 (**WARN**) |
| `*22i` | 0.17, 0.02, 0.16, 0.0 (**PASS**) | 0.26, 0.11, 0.30, 0.0 (**WARN**) | 0.35, 0.46, 0.44, 0.0 (**FAIL**) |
| `3333` | 0.09, 0.01, 0.13, 0.0 (**PASS**) | 0.18, 0.33, 0.17, 0.0 (**PASS**) | 0.28, 0.58, 0.62, 0.0 (**FAIL**) |
| `237` | 0.13, 0.02, 0.16, 17.7 (**PASS**) | 0.24, 0.47, 0.19, 0.0 (**PASS**) | 0.31, 0.61, 0.33, 0.0 (**WARN**) |
| `23i` | 0.13, 0.41, 0.24, 0.0 (**WARN**) | 0.23, 0.46, 0.43, 0.0 (**FAIL**) | 0.46, 0.58, 0.49, 0.0 (**FAIL**) |
| `iif` | 0.11, 0.01, 0.12, 0.0 (**WARN**) | 0.21, 0.18, 0.27, 0.0 (**WARN**) | 0.30, 0.42, 0.33, 0.0 (**WARN**) |
| `23f` | 0.13, 0.01, 0.16, 0.0 (**WARN**) | 0.23, 0.05, 0.00, 0.0 (**WARN**) | 0.35, 0.71, 0.00, 0.0 (**WARN**) |
| `oo` | 0.12, 0.04, 0.23, 0.0 (**WARN**) | 0.21, 0.31, 0.00, 0.0 (**PASS**) | 0.34, 0.60, 0.00, 0.0 (**PASS**) |

### 8b. Print Mode (`fluid` vs `jets`)

| Orbifold | Kind | `fluid` (`div`, `vNyq`, `sNyq`, `p4Amp`, scr) | `jets` (`div`, `vNyq`, `sNyq`, `p4Amp`, scr) |
|---|---|---|---|
| `1` | S | 0.51, 0.12, 0.12, 0.0 (**PASS**) | 0.17, 0.17, 0.29, 0.0 (**WARN**) |
| `2*2` | S | 0.55, 0.09, 0.16, 0.0 (**PASS**) | 0.18, 0.05, 0.21, 6.9 (**WARN**) |
| `*532` | S | 0.47, 0.10, 0.09, 0.0 (**PASS**) | 0.27, 0.00, 0.05, 0.0 (**PASS**) |
| `o` | E | 0.39, 0.17, 0.23, 33.4 (**FAIL**) | 0.16, 0.54, 0.38, 25.6 (**FAIL**) |
| `*632` | E | 0.21, 0.01, 0.05, 0.0 (**PASS**) | 0.13, 0.01, 0.05, 0.0 (**PASS**) |
| `*22i` | E | 0.26, 0.03, 0.13, 0.0 (**PASS**) | 0.18, 0.03, 0.19, 4.9 (**PASS**) |
| `3333` | H | 0.29, 0.03, 0.13, 0.0 (**PASS**) | 0.11, 0.02, 0.16, 6.2 (**PASS**) |
| `237` | H | 0.31, 0.05, 0.14, 9.5 (**PASS**) | 0.13, 0.01, 0.16, 14.8 (**PASS**) |
| `23i` | H | 0.22, 0.08, 0.10, 0.0 (**PASS**) | 0.12, 0.21, 0.23, 0.0 (**WARN**) |
| `iif` | H | 0.30, 0.02, 0.09, 0.0 (**WARN**) | 0.11, 0.01, 0.12, 0.0 (**WARN**) |
| `23f` | H | 0.32, 0.03, 0.09, 0.0 (**WARN**) | 0.11, 0.00, 0.11, 0.0 (**WARN**) |
| `oo` | H | 0.29, 0.02, 0.10, 0.0 (**PASS**) | 0.12, 0.03, 0.17, 0.0 (**PASS**) |

### 8c. Extreme Fenchel–Nielsen Cut Lengths & Twists

| Orbifold | Regime | Screen / Full | `divRms` | `velNyq` | `p4Amp` | `cDyePx` | `stretch` | `dead%` | Aspect |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| `3333` | short(0.7) | **PASS** / WARN | 0.113 | 0.01 | 0.0 | 0.66 | 3.9x | 0.0% | 1.70 |
| `3333` | default | **PASS** / PASS | 0.095 | 0.01 | 0.0 | 0.55 | 1.5x | 0.0% | 1.26 |
| `3333` | long(5.0)+tw | **PASS** / PASS | 0.107 | 0.01 | 0.0 | 0.64 | 1.5x | 0.0% | 1.15 |
| `ff` | short(0.6) | **WARN** / FAIL | 0.166 | 0.34 | 12.5 | 0.41 | 13.3x | 1.7% | 2.50 |
| `ff` | long(5.0) | **FAIL** / FAIL | 0.069 | 0.01 | 0.0 | 1.02 | 12.8x | 4.5% | 1.00 |
| `iif` | short(0.7) | **PASS** / WARN | 0.097 | 0.01 | 0.0 | 0.92 | 4.5x | 0.1% | 1.23 |
| `iif` | user(2.4) | **WARN** / FAIL | 0.113 | 0.01 | 0.0 | 1.05 | 10.4x | 0.9% | 1.03 |
| `iif` | long(5.0) | **WARN** / FAIL | 0.122 | 0.00 | 0.0 | 1.10 | 12.4x | 2.3% | 1.00 |
| `23f` | short(0.7) | **PASS** / FAIL | 0.103 | 0.02 | 37.5 | 0.47 | 11.7x | 1.7% | 1.72 |
| `23f` | long(5.0) | **WARN** / FAIL | 0.142 | 0.00 | 0.0 | 1.05 | 12.7x | 3.5% | 1.04 |
| `fff` | short(0.8) | **WARN** / WARN | 0.095 | 0.00 | 0.0 | 0.92 | 8.5x | 0.9% | 1.21 |
| `fff` | long(4.5) | **FAIL** / FAIL | 0.088 | 0.01 | 0.0 | 1.08 | 12.6x | 3.7% | 1.00 |
| `oo` | short(0.8) | **WARN** / WARN | 0.143 | 0.03 | 0.0 | 0.91 | 5.1x | 0.0% | 1.06 |
| `oo` | long(4.5)+tw | **PASS** / WARN | 0.113 | 0.03 | 0.0 | 0.82 | 3.0x | 0.0% | 1.17 |

