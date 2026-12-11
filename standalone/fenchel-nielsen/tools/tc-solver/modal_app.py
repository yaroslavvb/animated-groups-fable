"""modal_app.py: solver.py on Modal's GPUs ("Time + Color": his word of Thu 10 Dec 2026, "feel free to use modal GPUs
... to test out finding some intermediate solutions").

    modal run --detach modal_app.py --cases case-o.json,case-442c.json --nus 0.03,0.02,0.012,0.008 --n 192
    modal run modal_app.py --selftest 1 --cases case-o.json

One container for each case. Each writes to the Volume `agf-tc-solver`, under the case's name, as it goes:
    <name>/result.json      what was found at each viscosity: the plain simulation's rows, Newton's history, multipliers
    <name>/w-<nu>.pt        the frame of the law
    <name>/film-<nu>-law.mp4, film-<nu>-sim.mp4, strip-<nu>.png
Bring them back with `modal volume get agf-tc-solver <name> <folder>`.
"""
import json
import os

import modal

APP = "agf-tc-solver"
app = modal.App(APP)
image = (
    modal.Image.debian_slim(python_version="3.11")
    .pip_install("torch==2.5.1", "numpy", "pillow", "imageio", "imageio-ffmpeg")
    .add_local_file(os.path.join(os.path.dirname(os.path.abspath(__file__)), "solver.py"), "/root/solver.py")
)
vol = modal.Volume.from_name(APP, create_if_missing=True)

INKS = [(0.10, 0.55, 1.00), (1.00, 0.42, 0.10), (0.20, 0.85, 0.45), (0.85, 0.30, 0.90), (0.95, 0.85, 0.20), (0.20, 0.85, 0.90), (1.00, 0.35, 0.55), (0.60, 0.85, 0.20)]


def _window(case, width=420, cells=2.2):
    """Where each pixel of a picture stands on the grid: the picture is a square of the plane, `cells` sides of the torus across."""
    import numpy as np
    B = case.B.cpu().numpy()
    side = cells * max(np.hypot(*B[:, 0]), np.hypot(*B[:, 1]))
    xs = (np.arange(width) + 0.5) / width * side - 0.5 * side
    X, Y = np.meshgrid(xs, -xs)
    Bi = np.linalg.inv(B)
    U = (Bi[0, 0] * X + Bi[0, 1] * Y) % 1.0
    V = (Bi[1, 0] * X + Bi[1, 1] * Y) % 1.0
    return (np.floor(U * case.N).astype(int) % case.N, np.floor(V * case.N).astype(int) % case.N)


def _picture(case, win, w, c, wmax, cmax):
    """One frame as a picture of the plane: the inks in their colours, over the whirls in grey."""
    import numpy as np
    I, J = win
    rgb = np.zeros(I.shape + (3,))
    for k in range(c.shape[0]):
        v = np.clip(c[k].numpy()[I, J] / max(1e-12, cmax), 0, 1) ** 0.7
        for ch in range(3):
            rgb[..., ch] += v * INKS[k % len(INKS)][ch]
    whirl = np.clip(np.abs(w.numpy()[I, J]) / max(1e-12, wmax), 0, 1) ** 0.6
    return (255 * np.clip(0.04 + 0.92 * rgb + 0.10 * whirl[..., None], 0, 1)).astype("uint8")


def _write_film(case, shots, path):
    import imageio
    win = _window(case)
    wmax = max(float(a.abs().max()) for a, _ in shots)
    cmax = max(float(b.max()) for _, b in shots)
    frames = [_picture(case, win, a, b, wmax, 0.8 * cmax) for a, b in shots]
    imageio.mimsave(path, frames, fps=max(1, round(len(frames) / case.T)), macro_block_size=4)
    return frames


@app.function(image=image, volumes={"/out": vol}, cpu=2, memory=4096, timeout=900)
def selftest(spec_json: str, name: str, n: int = 48):
    import sys
    import torch
    sys.path.insert(0, "/root")
    import solver
    case = solver.Case(json.loads(spec_json), N=n)
    g = torch.Generator().manual_seed(1)
    w = torch.randn(n, n, generator=g, dtype=torch.float64); w = w - w.mean()
    out = {"name": name, "n": n, "syms": len(case.syms), "m": case.m, "speed": case.speed, "dx": case.dx}
    nu = 0.03
    # 1: a symmetry that costs nothing carries a flow to a flow
    worst = 0.0
    for s in case.syms[1:]:
        a = case.flow(case.act(s, w), 0.0, 0.3, nu)
        b = case.act(s, case.flow(w, 0.0, 0.3, nu))
        worst = max(worst, solver.norm(a - b) / solver.norm(b))
    out["free symmetry"] = worst
    # 2: the symmetry that costs one part carries the flow of one part of the period to the flow of the next part
    if case.g1 is not None:
        P = case.part()
        a = case.flow(case.act(case.g1, w), P, P + 0.3, nu)
        b = case.act(case.g1, case.flow(w, 0.0, 0.3, nu))
        out["the law, in what is put in"] = solver.norm(a - b) / solver.norm(b)
        # and it is not a symmetry at one moment
        a0 = case.flow(case.act(case.g1, w), 0.0, 0.3, nu)
        out["the same without the time"] = solver.norm(a0 - b) / solver.norm(b)
    # 3: the projection is one
    p = case.project(w)
    out["projection twice"] = solver.norm(case.project(p) - p) / solver.norm(p)
    print(json.dumps(out, indent=1))
    return out


@app.function(image=image, volumes={"/out": vol}, gpu=["T4", "L4", "A10G"], cpu=2, memory=8192, timeout=1800, scaledown_window=20)
def solve(spec_json: str, name: str, nus: list, n: int = 192, drag: float = -1.0, sim_periods: int = 14, films: bool = True):
    import sys
    import time
    import torch
    sys.path.insert(0, "/root")
    import solver
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    if drag < 0:
        drag = solver.PAGE_DRAG                      # (the page's own drag on the flow, unless another is asked)
    case = solver.Case(json.loads(spec_json), N=n, device=dev)
    os.makedirs(f"/out/{name}", exist_ok=True)
    res = {"name": name, "sig": case.spec["sig"], "text": case.spec["text"], "n": n, "device": torch.cuda.get_device_name(0) if dev == "cuda" else "cpu",
           "speed": case.speed, "dx": case.dx, "period": case.T, "m": case.m, "drag": drag, "runs": []}
    log = lambda s: print(f"[{name}] {s}", flush=True)
    guess = None
    for nu in nus:
        t0 = time.time()
        run = {"nu": nu}
        log(f"viscosity {nu}, drag {drag:.3f}: simulating from rest, {sim_periods} periods")
        w_sim, rows = solver.simulate(case, nu, drag, periods=sim_periods, log=log)
        run["simulation"] = rows
        # Newton from the last film that was found (a viscosity higher), or from where the simulation got to
        start = guess if guess is not None else w_sim
        log("Newton's method on one frame")
        w, info = solver.newton(case, start, nu, drag, log=log)
        if not info["converged"] and guess is not None:
            log("  again, from the simulation's frame")
            w2, info2 = solver.newton(case, w_sim, nu, drag, log=log)
            if info2["residual"] < info["residual"]:
                w, info = w2, info2
        run["newton"] = info
        if info["converged"]:
            guess = w
            run["multipliers, any disturbance"] = solver.multipliers(case, w, nu, drag, k=28)
            run["multipliers, symmetric disturbances"] = solver.multipliers(case, w, nu, drag, k=20, symmetric=True)
            lead = max(abs(complex(a, b)) for a, b in run["multipliers, any disturbance"])
            run["leading multiplier"] = lead
            run["a period multiplies a disturbance by"] = lead ** case.m
            run["distance of the simulation from the law's film"] = solver.norm(w_sim - w) / max(1e-12, solver.norm(w))
            log(f"  found: residual {info['residual']:.1e}; the largest multiplier {lead:.4f} a part, {lead ** case.m:.4f} a period")
            torch.save(w.cpu(), f"/out/{name}/w-{nu}.pt")
            if films:
                shots = solver.film(case, w, nu, drag, exact=True, log=log)
                fl = _write_film(case, shots, f"/out/{name}/film-{nu}-law.mp4")
                shots_s = solver.film(case, w_sim, nu, drag, exact=False, settle=6, log=log)
                fs_ = _write_film(case, shots_s, f"/out/{name}/film-{nu}-sim.mp4")
                import numpy as np
                from PIL import Image
                k = len(fl) // 4
                strip = np.concatenate([np.concatenate([f[i * k] for i in range(4)], axis=1) for f in (fl, fs_)], axis=0)
                Image.fromarray(strip).save(f"/out/{name}/strip-{nu}.png")
        run["seconds"] = round(time.time() - t0, 1)
        res["runs"].append(run)
        with open(f"/out/{name}/result.json", "w") as f:
            json.dump(res, f, indent=1)
        vol.commit()
    return res


@app.function(image=image, volumes={"/out": vol}, gpu=["T4", "L4", "A10G"], cpu=2, memory=8192, timeout=1800, scaledown_window=20)
def hold(spec_json: str, name: str, nu: float, n: int = 128, drag: float = 0.0, gains: list = (0.25, 1.0, 4.0), periods: int = 16):
    """The fluid with a hand on it (solver.feedback), for each of several strengths of the hand, from rest."""
    import sys
    import time
    import torch
    sys.path.insert(0, "/root")
    import solver
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    case = solver.Case(json.loads(spec_json), N=n, device=dev)
    os.makedirs(f"/out/{name}", exist_ok=True)
    log = lambda s: print(f"[{name}] {s}", flush=True)
    res = {"name": name, "sig": case.spec["sig"], "text": case.spec["text"], "n": n, "nu": nu, "drag": drag, "runs": []}
    for g in gains:
        t0 = time.time()
        log(f"a hand of strength {g} a second, viscosity {nu}, drag {drag:.3f}")
        w, rows = solver.feedback(case, nu, drag, gain=g, periods=periods, log=log)
        # what the film is worth without the hand: is it a film of the fluid's own? (Newton from it: how far it had to go)
        w2, info = solver.newton(case, w, nu, drag, log=lambda s_: None, maxit=6)
        res["runs"].append({"gain": g, "rows": rows, "newton after": info, "distance to the law's film": solver.norm(w2 - w) / max(1e-12, solver.norm(w2)), "seconds": round(time.time() - t0, 1)})
        log(f"  Newton from it: residual {info['residual']:.1e} after {info['flows']} flows; the hand's film was {res['runs'][-1]['distance to the law' + chr(39) + 's film']:.2e} from the law's")
        with open(f"/out/{name}/hold.json", "w") as f:
            json.dump(res, f, indent=1)
        vol.commit()
    return res


@app.local_entrypoint()
def main(cases: str, nus: str = "0.03,0.02,0.012,0.008", n: int = 192, selftest_only: int = 0, drag: float = -1.0, sim_periods: int = 14, films: int = 1, tag: str = "",
         hold_gains: str = "", periods: int = 16):
    calls = []
    for path in cases.split(","):
        name = os.path.splitext(os.path.basename(path))[0] + (("-" + tag) if tag else "")
        spec = open(path).read()
        if hold_gains:
            # (the fluid with a hand on it: one viscosity, the first of --nus; --drag as given, 0 unless said)
            calls.append(hold.spawn(spec, name, float(nus.split(",")[0]), n, max(0.0, drag), [float(x) for x in hold_gains.split(",")], periods))
        elif selftest_only:
            print(selftest.remote(spec, name))
        else:
            calls.append(solve.spawn(spec, name, [float(x) for x in nus.split(",")], n, drag, sim_periods, bool(films)))
    for c in calls:
        print("spawned", c.object_id)


@app.local_entrypoint()
def watch(case: str, nus: str = "0.02,0.01", n: int = 192, tag: str = "watch", sim_periods: int = 10):
    """One case, waited for, with its log in the terminal."""
    name = os.path.splitext(os.path.basename(case))[0] + "-" + tag
    res = solve.remote(open(case).read(), name, [float(x) for x in nus.split(",")], n, -1.0, sim_periods, False)
    print(json.dumps({"name": res["name"], "runs": [{k: v for k, v in r.items() if k != "simulation"} for r in res["runs"]]}, indent=1)[:3000])
