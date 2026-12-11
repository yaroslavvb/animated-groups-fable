"""solver.py: a film with a symmetry in space and time, found and not waited for ("Time + Color").

The page lays its jets so that, with phi = (sigma, tau) the map from the surface's group to a permutation of the
colours and an offset in Z/m,

    ink(g x, t + tau(g) T / m) = sigma(g) . ink(x, t)        for every g of the group

holds for what is PUT IN. Whether the fluid then gives a film that has the law is another matter (README, "Does the
film come round?"). This module asks it of a model fluid, off the page: the two-dimensional Navier-Stokes equations
on the fluid's own torus, pushed by the page's own jets (export-case.mjs writes them out), and looks for the film
that has the law by Newton's method, as "clockwork orbits" did for the Brusselator. The forcing has the period T, so
the period is known and the unknown is one frame.

    vorticity   w_t + u . grad w = nu lap w - drag w + curl f(x, t)
    ink k       c_t + u . grad c = kappa lap c - fade c + s_k(x, t)

The frame w0 at t = 0 is a film with the law exactly when

    R(w0) := S_g^{-1} Flow_{0 -> T/m}(w0) = w0,

with g one symmetry that costs one part of the period and S_g its action on a vorticity (w(g^{-1} x), with the sign of
g: a mirror turns a whirl over). R is "run one part of the period, then carry the picture back by g". Simulating is
iterating R, which finds the film only if it is stable; Newton's method on R(w) - w does not ask.

Everything is on a grid of N x N points of the torus, in the torus's own coordinates, by Fourier series: every
symmetry of the torus carries the grid to itself, so the discrete equations have the symmetries exactly.
"""
import json
import math
import time

import torch

TAU = 2.0 * math.pi
# The page's own numbers for the Jets (src/jets.js, JET_LOOKS.glow): every sixtieth of a second the flow is multiplied
# by 0.992 and the ink by 0.9955. As rates: a drag of 0.48 a second on the flow, a fade of 0.27 a second on the ink.
PAGE_DRAG = -60.0 * math.log(0.992)
PAGE_FADE = -60.0 * math.log(0.9955)


class Case:
    """A flat surface under an assignment, as export-case.mjs wrote it, on a grid."""

    def __init__(self, spec, N=192, device="cpu", dtype=torch.float64):
        self.spec, self.N, self.dev, self.dt_ = spec, N, device, dtype
        self.T = float(spec["period"]); self.m = int(spec["m"]); self.n = int(spec["n"])
        e1, e2 = spec["e1"], spec["e2"]
        B = torch.tensor([[e1[0], e2[0]], [e1[1], e2[1]]], dtype=dtype, device=device)   # columns: the torus's sides
        self.B, Binv = B, torch.linalg.inv(B)
        n = torch.fft.fftfreq(N, d=1.0 / N, device=device).to(dtype)
        n1, n2 = torch.meshgrid(n, n, indexing="ij")                    # field[i, j] stands at u = i / N, v = j / N
        self.kx = TAU * (Binv[0, 0] * n1 + Binv[1, 0] * n2)
        self.ky = TAU * (Binv[0, 1] * n1 + Binv[1, 1] * n2)
        self.k2 = self.kx ** 2 + self.ky ** 2
        self.k2inv = torch.where(self.k2 > 0, 1.0 / self.k2, torch.zeros_like(self.k2))
        # the two-thirds rule, as a disc of wavevectors: a disc is carried to itself by every symmetry of the lattice
        # (the square of the rule is not, on a lattice of triangles), and the largest disc inside the rule's square
        kcut = (TAU * N / 3.0) / max(math.hypot(*e1), math.hypot(*e2))
        # (a hair inside: wavevectors that stand on the disc's own rim, as (16, 8) does on a lattice of triangles with
        # 48 points a side, would fall in or out by rounding, each on its own)
        self.mask = (self.k2 < kcut * kcut * (1.0 - 1e-6)).to(dtype)
        i = torch.arange(N, device=device)
        self.I, self.J = torch.meshgrid(i, i, indexing="ij")
        self.U, self.V = self.I.to(dtype) / N, self.J.to(dtype) / N
        self.cell = float(abs(torch.linalg.det(B)))
        self.dx = math.sqrt(self.cell) / N
        # the symmetries that cost nothing in time (the kernel's, and with colours on, more: a colour is not a flow's)
        self.syms = [self._sym(s) for s in spec["syms"]]
        gens = spec["gens"]
        self.gens = [dict(g, **self._sym(g)) for g in gens]
        # one symmetry that costs one part of the period: a generator whose offset is prime to m, raised until it is 1
        self.g1 = None
        if self.m > 1:
            for g in self.gens:
                if math.gcd(int(g["time"]), self.m) == 1 and int(g["time"]) % self.m:
                    k = pow(int(g["time"]), -1, self.m)          # g^k costs exactly one part
                    self.g1 = self._power(g, k)
                    self.g1["perm"] = self._perm_power(g["perm"], k)
                    break
            if self.g1 is None:
                raise ValueError("no generator costs a part of the period that is prime to m")
        self._lay()

    # ---- symmetries on the grid

    def _sym(self, s):
        """{ M, t, det } in the torus's coordinates -> the grid's own shuffle: out[i, j] = field[src]."""
        N = self.N
        M = [int(round(x)) for x in s["M"]]
        tN = [s["t"][0] * N, s["t"][1] * N]
        tI = [int(round(x)) for x in tN]
        if max(abs(tN[0] - tI[0]), abs(tN[1] - tI[1])) > 1e-6:
            raise ValueError(f"the grid of {N} does not fit a symmetry's shift {s['t']}")
        det = M[0] * M[3] - M[1] * M[2]
        assert abs(det) == 1
        Mi = [M[3] * det, -M[1] * det, -M[2] * det, M[0] * det]          # the inverse (det is its own inverse)
        # (g f)(x) = f(g^{-1} x): the point (i, j) takes the value at M^{-1}((i, j) - t)
        di, dj = self.I - tI[0], self.J - tI[1]
        si = (Mi[0] * di + Mi[1] * dj) % N
        sj = (Mi[2] * di + Mi[3] * dj) % N
        # and the other way (g^{-1} f)(x) = f(g x)
        ti = (M[0] * self.I + M[1] * self.J + tI[0]) % N
        tj = (M[2] * self.I + M[3] * self.J + tI[1]) % N
        return {"M": M, "tI": tI, "det": det, "src": (si, sj), "fwd": (ti, tj), "A": s.get("A")}

    def _power(self, g, k):
        M, t = [1, 0, 0, 1], [0.0, 0.0]
        for _ in range(k):
            gm = g["M"] if isinstance(g["M"], list) else g["M"]
            M2 = [gm[0] * M[0] + gm[1] * M[2], gm[0] * M[1] + gm[1] * M[3], gm[2] * M[0] + gm[3] * M[2], gm[2] * M[1] + gm[3] * M[3]]
            t = [gm[0] * t[0] + gm[1] * t[1] + g["t"][0], gm[2] * t[0] + gm[3] * t[1] + g["t"][1]]
            M = M2
        out = self._sym({"M": M, "t": [t[0] % 1.0, t[1] % 1.0]})
        return out

    @staticmethod
    def _perm_power(p, k):
        out = list(range(len(p)))
        for _ in range(k):
            out = [p[x] for x in out]
        return out

    def act(self, g, w, sign=True):
        """(S_g w)(x) = +-w(g^{-1} x): a vorticity changes sign under a mirror, an ink does not."""
        out = w[..., g["src"][0], g["src"][1]]
        return out * g["det"] if sign else out

    def act_inv(self, g, w, sign=True):
        out = w[..., g["fwd"][0], g["fwd"][1]]
        return out * g["det"] if sign else out

    def project(self, w, sign=True):
        """The mean over the symmetries that cost nothing: what of w has them."""
        acc = torch.zeros_like(w)
        for s in self.syms:
            acc = acc + self.act(s, w, sign)
        return acc / len(self.syms)

    # ---- the jets

    def _bump(self, uv, r):
        """A round bump of radius r at the torus's point uv (the nearest copy of it)."""
        du = self.U - uv[0]; du = du - torch.round(du)
        dv = self.V - uv[1]; dv = dv - torch.round(dv)
        x = self.B[0, 0] * du + self.B[0, 1] * dv
        y = self.B[1, 0] * du + self.B[1, 1] * dv
        return torch.exp(-(x * x + y * y) / (2.0 * r * r))

    def _lay(self):
        """The push of the jets and their ink, one still field for each part of the period."""
        N, m = self.N, self.m
        # (the inks: one for each colour where the assignment has colours; else one for each feature, as the page has it)
        self.by_feature = self.n <= 1
        feats = sorted({int(j["feature"]) for j in self.spec["jets"]})
        n = len(feats) if self.by_feature else self.n
        self.inks = n
        fx = torch.zeros(m, N, N, dtype=self.dt_, device=self.dev); fy = torch.zeros_like(fx)
        ink = torch.zeros(m, n, N, N, dtype=self.dt_, device=self.dev)
        self.speed = 0.0
        # (the page lists a jet once and its engine lays it through every symmetry that costs nothing: so here)
        for j in self.spec["jets"]:
            v = int(round(j["phase"] * m)) % m
            r = j["radius"]
            u = self.spec["speed"] * j["base"] * j["gain"]              # the stream's own speed, as the page has it
            self.speed = max(self.speed, u)
            a = (u * u) / (2.0 * r)                                     # the page's push: u^2 / (2 r)
            for s in self.spec["syms"]:
                M, t, A = s["M"], s["t"], s["A"]
                uv = [M[0] * j["uv"][0] + M[1] * j["uv"][1] + t[0], M[2] * j["uv"][0] + M[3] * j["uv"][1] + t[1]]
                hx = A[0] * j["ahead"][0] + A[1] * j["ahead"][1]
                hy = A[2] * j["ahead"][0] + A[3] * j["ahead"][1]
                b = self._bump(uv, r)
                fx[v] += a * hx * b; fy[v] += a * hy * b
                ink[v, feats.index(int(j["feature"])) if self.by_feature else int(j["colour"]) % n] += self._bump(uv, 1.3 * r)
        hat = torch.fft.fft2
        self.curl_hat = (1j * self.kx * hat(fy) - 1j * self.ky * hat(fx)) * self.mask
        self.ink_hat = hat(ink) * self.mask

    def envelope(self, t):
        """How hard each part of the period's jets blow at the time t: a steady breath and one puff a period."""
        ph = (t / self.T - torch.arange(self.m, dtype=self.dt_, device=self.dev) / self.m)
        return 0.45 + 1.1 * (0.5 + 0.5 * torch.cos(TAU * ph)) ** 4

    # ---- the fluid

    def velocity(self, w_hat):
        psi = w_hat * self.k2inv                                         # w = -lap psi
        u = torch.fft.ifft2(1j * self.ky * psi).real
        v = torch.fft.ifft2(-1j * self.kx * psi).real
        return u, v

    def advect(self, f_hat, u, v):
        fx = torch.fft.ifft2(1j * self.kx * f_hat).real
        fy = torch.fft.ifft2(1j * self.ky * f_hat).real
        return -torch.fft.fft2(u * fx + v * fy) * self.mask

    def flow(self, w, t0, t1, nu, drag=0.0, steps=None, ink=None, kappa=0.0, fade=0.0, frames=None):
        """The vorticity w (and inks, if given) carried from t0 to t1 by fourth-order steps with the stiff part exact."""
        if steps is None:
            steps = max(8, int(math.ceil((t1 - t0) * 2.2 * self.speed / self.dx / 0.9)))
        h = (t1 - t0) / steps
        L = -nu * self.k2 - drag
        E, E2 = torch.exp(L * h / 2), torch.exp(L * h)
        wh = torch.fft.fft2(w) * self.mask
        if ink is not None:
            Lc = -kappa * self.k2 - fade
            Ec, Ec2 = torch.exp(Lc * h / 2), torch.exp(Lc * h)
            ch = torch.fft.fft2(ink) * self.mask

        def rhs(wh_, ch_, t):
            env = self.envelope(t)
            u, v = self.velocity(wh_)
            nw = self.advect(wh_, u, v) + torch.einsum("v,vij->ij", env.to(self.curl_hat.dtype), self.curl_hat)
            nc = None
            if ch_ is not None:
                nc = self.advect(ch_, u, v) + torch.einsum("v,vkij->kij", env.to(self.ink_hat.dtype), self.ink_hat)
            return nw, nc

        out = []
        for s in range(steps):
            t = t0 + s * h
            a, ac = rhs(wh, ch if ink is not None else None, t)
            b, bc = rhs(E * (wh + 0.5 * h * a), Ec * (ch + 0.5 * h * ac) if ink is not None else None, t + 0.5 * h)
            c, cc = rhs(E * wh + 0.5 * h * b, Ec * ch + 0.5 * h * bc if ink is not None else None, t + 0.5 * h)
            d, dc = rhs(E2 * wh + h * E * c, Ec2 * ch + h * Ec * cc if ink is not None else None, t + h)
            wh = E2 * wh + (h / 6.0) * (E2 * a + 2.0 * E * (b + c) + d)
            if ink is not None:
                ch = Ec2 * ch + (h / 6.0) * (Ec2 * ac + 2.0 * Ec * (bc + cc) + dc)
            if frames is not None and (s + 1) % frames == 0:
                out.append((torch.fft.ifft2(wh).real.clone(), torch.fft.ifft2(ch).real.clone() if ink is not None else None))
        w1 = torch.fft.ifft2(wh).real
        c1 = torch.fft.ifft2(ch).real if ink is not None else None
        return (w1, c1, out) if (ink is not None or frames is not None) else w1

    # ---- the film that has the law

    def back(self, w):
        """One part of the period on, carried back by the symmetry that costs it."""
        return self.act_inv(self.g1, w) if self.g1 is not None else w

    def part(self):
        return self.T / self.m

    def R(self, w, nu, drag=0.0):
        return self.back(self.flow(w, 0.0, self.part(), nu, drag))

    def ink_back(self, c):
        """The inks one part of the period on, carried back: the picture by the symmetry, the colours by its permutation."""
        if self.g1 is None:
            return c
        moved = self.act_inv(self.g1, c, sign=False)
        p = list(range(c.shape[0])) if self.by_feature else (self.g1.get("perm") or list(range(c.shape[0])))
        # ink(g x, t + T/m) = sigma(g) ink(x, t): the colour k at x now was the colour sigma^{-1}... carried back, colour p[k] is k
        out = torch.zeros_like(moved)
        for k in range(c.shape[0]):
            out[k] = moved[p[k] % c.shape[0]]
        return out


def norm(x):
    return float(torch.linalg.vector_norm(x))


def gmres(A, b, tol=1e-3, restart=40, maxit=80):
    """Solve A x = b for x, A a function: restarted GMRES. Gives x, the relative residual, how many times A was used."""
    x = torch.zeros_like(b); used = 0
    bn = norm(b)
    if bn == 0:
        return x, 0.0, 0
    res = 1.0
    while used < maxit:
        r = b - A(x) if used else b.clone()
        if used:
            used += 1
        beta = norm(r)
        if beta / bn < tol:
            return x, beta / bn, used
        Q = [r / beta]
        H = torch.zeros(restart + 1, restart, dtype=b.dtype, device=b.device)
        g = torch.zeros(restart + 1, dtype=b.dtype, device=b.device); g[0] = beta
        k_done = 0
        for k in range(restart):
            v = A(Q[k]); used += 1
            for i in range(k + 1):
                H[i, k] = torch.sum(Q[i] * v); v = v - H[i, k] * Q[i]
            H[k + 1, k] = torch.linalg.vector_norm(v)
            k_done = k + 1
            y = torch.linalg.lstsq(H[: k + 2, : k + 1], g[: k + 2].unsqueeze(1)).solution.squeeze(1)
            res = norm(H[: k + 2, : k + 1] @ y - g[: k + 2]) / bn
            if float(H[k + 1, k]) < 1e-14 or res < tol or used >= maxit:
                break
            Q.append(v / H[k + 1, k])
        y = torch.linalg.lstsq(H[: k_done + 1, :k_done], g[: k_done + 1].unsqueeze(1)).solution.squeeze(1)
        for i in range(k_done):
            x = x + y[i] * Q[i]
        if res < tol:
            break
    return x, res, used


def newton(case, w, nu, drag=0.0, tol=1e-9, maxit=14, log=print):
    """The frame w with R(w) = w, by Newton's method with GMRES inside. Gives w and what happened."""
    hist, used = [], 0
    w = case.project(w)
    Rw = case.R(w, nu, drag); used += 1
    F = case.project(Rw) - w
    scale = max(1e-12, norm(w))
    for it in range(maxit):
        rel = norm(F) / scale
        hist.append(rel)
        log(f"    newton {it}: |R(w) - w| / |w| = {rel:.3e}")
        if rel < tol:
            break

        def J(v):
            vn = norm(v)
            if vn == 0:
                return v
            eps = 1e-6 * (1.0 + scale) / vn
            vp = case.project(v)
            return (case.project(case.R(w + eps * vp, nu, drag)) - Rw_p) / eps - vp

        Rw_p = case.project(Rw)
        d, lin, k = gmres(J, -F, tol=max(1e-4, min(1e-2, 0.1 * rel)), restart=40, maxit=120)
        used += k
        # a step is taken whole unless it makes things worse; then half of it, and half again
        step, ok = 1.0, False
        for _ in range(6):
            w2 = case.project(w + step * d)
            R2 = case.R(w2, nu, drag); used += 1
            F2 = case.project(R2) - w2
            if norm(F2) < (1.0 - 1e-4 * step) * norm(F) or norm(F2) / max(1e-12, norm(w2)) < tol:
                ok = True
                break
            step *= 0.5
        log(f"      gmres: {k} flows, residual {lin:.1e}; step {step:g}{'' if ok else ' (no gain)'}")
        if not ok:
            break
        w, Rw, F, scale = w2, R2, F2, max(1e-12, norm(w2))
    rel = norm(F) / scale
    if not hist or hist[-1] != rel:
        hist.append(rel)
    return w, {"residual": rel, "history": hist, "flows": used, "converged": rel < tol}


def multipliers(case, w, nu, drag=0.0, k=24, symmetric=False, seed=0):
    """The largest multipliers of R at its fixed frame w, by Arnoldi: what a small disturbance is multiplied by in one
    part of the period (carried back). `symmetric`: only disturbances that have the symmetries that cost nothing."""
    g = torch.Generator(device="cpu").manual_seed(seed)
    v0 = torch.randn(w.shape, generator=g, dtype=w.dtype).to(w.device)
    v0 = v0 - v0.mean()
    if symmetric:
        v0 = case.project(v0)
    Rw = case.R(w, nu, drag)
    scale = max(1e-12, norm(w))

    def J(v):
        eps = 1e-6 * (1.0 + scale) / max(1e-300, norm(v))
        out = (case.R(w + eps * v, nu, drag) - Rw) / eps
        return case.project(out) if symmetric else out

    Q = [v0 / norm(v0)]
    H = torch.zeros(k + 1, k, dtype=w.dtype)
    kk = k
    for j in range(k):
        v = J(Q[j])
        for i in range(j + 1):
            H[i, j] = float(torch.sum(Q[i] * v)); v = v - H[i, j] * Q[i]
        H[j + 1, j] = norm(v)
        if float(H[j + 1, j]) < 1e-12:
            kk = j + 1
            break
        Q.append(v / H[j + 1, j])
    ev = torch.linalg.eigvals(H[:kk, :kk])
    order = torch.argsort(ev.abs(), descending=True)
    return [(float(ev[i].real), float(ev[i].imag)) for i in order[: min(8, kk)]]


def simulate(case, nu, drag=0.0, periods=12, w=None, log=print):
    """The plain way: start (from rest, or from w) and wait. After each period: how far the frame is from the one a
    period before, and from itself one part of a period on, carried back (the law)."""
    N = case.N
    if w is None:
        w = torch.zeros(N, N, dtype=case.dt_, device=case.dev)
    rows = []
    for p in range(periods):
        w_before = w
        for s in range(case.m):
            # (each part of the period with its own breath of the jets: no carrying back here, the plain film)
            w = case.flow(w, s * case.part(), (s + 1) * case.part(), nu, drag)
        scale = max(1e-12, norm(w))
        rnd = norm(w - w_before) / scale
        law = norm(case.R(w, nu, drag) - w) / scale if case.g1 is not None else 0.0
        rows.append({"period": p + 1, "round": rnd, "law": law, "size": scale / N})
        log(f"    period {p + 1}: from a period before {rnd:.3e}; off the law {law:.3e}; |w| {scale / N:.3f}")
    return w, rows


def feedback(case, nu, drag=0.0, gain=1.0, periods=16, w=None, log=print):
    """The film looked for by the fluid itself, with a hand on it: at every moment the flow is drawn, at the rate
    `gain`, towards what it was one part of a period earlier, carried by the symmetry that costs that part,

        w_t = ... + gain * (S_g w(t - T/m) - w(t)).

    On a film that has the law the hand does nothing at all, so the film it finds is a film of the fluid's own; and a
    film with the law that the fluid alone would leave can be held by it (delayed feedback, as Pyragas used it to
    hold unstable periodic orbits; here with the symmetry in it). Gives the last frame and, for each period: how far
    the frame is from the one a period before, how far off the law, and how hard the hand pulled (against the
    flow's own size)."""
    N = case.N
    if w is None:
        w = torch.zeros(N, N, dtype=case.dt_, device=case.dev)
    P = case.part()
    steps = max(8, int(math.ceil(P * 2.2 * case.speed / case.dx / 0.9)))
    h = P / steps
    L = -nu * case.k2 - drag
    E, E2 = torch.exp(L * h / 2), torch.exp(L * h)
    wh = torch.fft.fft2(w) * case.mask
    hist = None                                   # the last part's frames, one for each step and the end: carried by g
    rows = []
    fft, ifft = torch.fft.fft2, torch.fft.ifft2
    carried = lambda xh: fft(case.act(case.g1, ifft(xh).real)) * case.mask if case.g1 is not None else xh

    def rhs(xh, t, target):
        env = case.envelope(t)
        u, v = case.velocity(xh)
        out = case.advect(xh, u, v) + torch.einsum("v,vij->ij", env.to(case.curl_hat.dtype), case.curl_hat)
        if target is not None:
            out = out + gain * (target - xh)
        return out

    for p in range(periods):
        w_before = ifft(wh).real
        pull = 0.0
        for part in range(case.m):
            now = [wh.clone()]
            for s_ in range(steps):
                t = part * P + s_ * h
                a0 = hist[s_] if hist is not None else None
                a1 = hist[s_ + 1] if hist is not None else None
                am = 0.5 * (a0 + a1) if hist is not None else None
                a = rhs(wh, t, a0)
                b = rhs(E * (wh + 0.5 * h * a), t + 0.5 * h, am)
                c = rhs(E * wh + 0.5 * h * b, t + 0.5 * h, am)
                d = rhs(E2 * wh + h * E * c, t + h, a1)
                wh = E2 * wh + (h / 6.0) * (E2 * a + 2.0 * E * (b + c) + d)
                now.append(wh.clone())
                if hist is not None and s_ % 16 == 0:
                    pull = max(pull, gain * float(torch.linalg.vector_norm(a0 - now[s_])) / max(1e-12, float(torch.linalg.vector_norm(now[s_]))))
            hist = [carried(x) for x in now]
        w_now = ifft(wh).real
        scale = max(1e-12, norm(w_now))
        rnd = norm(w_now - w_before) / scale
        law = norm(case.R(w_now, nu, drag) - w_now) / scale if case.g1 is not None else 0.0
        rows.append({"period": p + 1, "round": rnd, "law": law, "pull": pull})
        log(f"    period {p + 1}: from a period before {rnd:.3e}; off the law {law:.3e}; the hand pulls {pull:.3e} of the flow a second")
    return ifft(wh).real, rows


def film(case, w0, nu, drag=0.0, kappa=None, fade=None, settle=10, frames=48, exact=True, log=print):
    """One period of the inks under the film that starts at w0. `exact`: w0 is the frame of the law, and the vorticity
    is set back on it after every part of the period (carried by the symmetry), so that an unstable film stays."""
    n, N = case.inks, case.N
    kappa = 2.0e-4 if kappa is None else kappa
    fade = PAGE_FADE if fade is None else fade
    c = torch.zeros(n, N, N, dtype=case.dt_, device=case.dev)
    w = w0.clone()
    steps = max(8, int(math.ceil(case.part() * 2.2 * case.speed / case.dx / 0.9)))
    per_part = max(1, frames // case.m)
    steps = int(math.ceil(steps / per_part)) * per_part
    shots = []
    for p in range(settle + 1):
        for s in range(case.m):
            last = p == settle
            w1, c, out = case.flow(w, s * case.part(), (s + 1) * case.part(), nu, drag, steps=steps, ink=c, kappa=kappa, fade=fade,
                                   frames=steps // per_part if last else None)
            if last:
                shots += [(a.cpu(), b.cpu()) for a, b in out]
            if exact and case.g1 is not None:
                # the frame of the law one part on is the first frame carried by the symmetry
                w = case.act(case.g1, w) if s < case.m - 1 else w0.clone()
            else:
                w = w1
        if p < settle and p % 3 == 2:
            log(f"    inks settling: period {p + 1} of {settle}")
    return shots


def load(path, **kw):
    with open(path) as f:
        return Case(json.load(f), **kw)


if __name__ == "__main__":
    import sys
    case = load(sys.argv[1], N=int(sys.argv[2]) if len(sys.argv) > 2 else 96)
    nu = float(sys.argv[3]) if len(sys.argv) > 3 else 0.02
    t0 = time.time()
    w, rows = simulate(case, nu, periods=3)
    w, info = newton(case, w, nu)
    print(json.dumps(info), "in", round(time.time() - t0, 1), "s")
    print("multipliers", multipliers(case, w, nu, k=12))
