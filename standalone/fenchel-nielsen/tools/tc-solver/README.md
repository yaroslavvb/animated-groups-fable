# tc-solver: the film that has the law, found off the page

"Time + Color" lays the Jets so that, with φ = (σ, τ) the map from the surface's group to a permutation of the
colours and an offset in Z/m,

    ink(g x, t + τ(g) T / m) = σ(g) · ink(x, t)        for every g of the group

holds for what is put in. This folder asks whether a fluid then has a film with that law, and finds it. His words
(Thu 10 Dec 2026): "find a periodic solution . So this may need a solver, we talked about the time-symmetric
solver in …/clockwork-orbits", and "feel free to use modal GPUs (check gyroscope for isntructions) to test out
finding some intermediate solutions". What was found is in the page's README, "A solver, tried off the page".

| file | what |
|---|---|
| `export-case.mjs` | a flat surface under an assignment, written out as the page has it (node, no browser) |
| `solver.py` | the model fluid, Newton's method on one frame, multipliers, the plain simulation, the hand, films (PyTorch) |
| `modal_app.py` | the same on Modal's GPUs: `selftest`, `solve`, `hold` |

## Run it

```bash
# 1. a case, from the page's own code
node tools/tc-solver/export-case.mjs '*442' t2.0.0.1 442-c.json

# 2. on Modal (the CLI on the Intel is ~/.venvs/sutro-leaderboard/bin/modal; see gyroscope, _service/service-modal.md)
modal run modal_app.py --cases 442-c.json --selftest-only 1                      # the symmetries and the law, on a CPU
modal run --detach modal_app.py --cases 442-c.json --nus 0.02,0.01,0.005 --n 256 --tag drag
modal run --detach modal_app.py --cases 442-c.json --nus 0.005 --n 256 --drag 0.482 --hold-gains 0.1,0.25,0.5,1 --tag hold

# 3. what it wrote
modal volume get agf-tc-solver 442-c-drag out/
```

`--detach` matters: without it the app stops when the terminal's part ends, and the container with it. `--drag`
is the page's own (0.482 a second) unless given; `--drag 0` is a fluid with none. A viscosity takes four to seven
minutes on a T4 at 256 points a side, most of it the films. A container is a T4 with two cores: about $0.72 an hour.

## What is in a result

`<name>/result.json`: for each viscosity, the plain simulation's rows (after each period: how far the frame is from
the one a period before, and how far off the law), Newton's history, the largest multipliers of "one part of the
period, carried back" at the film (for any disturbance, and for those that have the free symmetries), and how far
the simulation ended from the film. `w-<nu>.pt` is the frame. `film-<nu>-law.mp4` is one period of the inks under
the film of the law (the vorticity set back on the film after every part, so that an unstable film stays);
`film-<nu>-sim.mp4` the same under the plain simulation; `strip-<nu>.png` four frames of each.

## The model, and what it is not

Two-dimensional Navier–Stokes in vorticity form on the fluid's torus, Fourier series, the stiff part exact and the
rest by fourth-order steps; the page's jets as round pushes of strength u²/(2r) with one puff a period; a drag on
the flow and a fade of the ink at the page's rates. It is not the page's engine: that one carries the flow along
itself on a grid (semi-Lagrangian), adds curl back to it, and keeps the symmetries by folding. The model has every
symmetry of the torus exactly, which the engine has not; that is what makes its answers clean, and what they
cannot say of the engine's own numbers.
