# splits_twist.py — which two-colour splits (homomorphisms phi: H_1(surface; Z/2) -> Z/2) does a full Twist keep?
# H_1 = A + B, A spanned by the g waists, B dual to it; the Twist of a curve c acts by x -> x + <x,c> c, so
# phi o T_c = phi + <.,c> phi(c). Brute force over every phi and every c in A (the waists and the curves off them):
#   - is phi kept by T_c exactly when phi(c) = 0?
#   - how many phi are kept by all of them (claim: 2^g, those that vanish on every waist: <., a> for a in A)?
#   - how many orbits do the phi fall into (claim: 2^(g+1) - 1, as for the classes themselves)?
#   python3 splits_twist.py > logs/splits_twist.log
par = lambda v: bin(v).count('1') & 1
for g in range(1, 5):
    n = 2 * g; N = 1 << n; lowA = (1 << g) - 1                       # bits 0..g-1: A (waists); bits g..2g-1: B
    form = lambda x, y: par((x & lowA) & (y >> g)) ^ par((x >> g) & (y & lowA))
    T = lambda c, x: x ^ (c if form(x, c) else 0)
    cs = [c for c in range(1, 1 << g)]                                 # the non-zero classes of A
    rule = all((all(par(phi & T(c, x)) == par(phi & x) for x in range(N))) == (par(phi & c) == 0) for phi in range(N) for c in cs)
    kept = [phi for phi in range(N) if all(par(phi & T(c, x)) == par(phi & x) for c in cs for x in range(N))]
    vanish = [phi for phi in range(N) if all(par(phi & (1 << i)) == 0 for i in range(g))]
    # the action on the phi themselves: phi -> phi o T_c ; as a bit mask, (phi o T_c) = phi ^ (phi(c) ? dual(c) : 0), dual(c) = <., c>
    dual = lambda c: sum((form(1 << i, c)) << i for i in range(n))
    act = lambda c, phi: phi ^ (dual(c) if par(phi & c) else 0)
    assert all(par(act(c, phi) & x) == par(phi & T(c, x)) for c in cs for phi in range(N) for x in range(N))
    seen, orbits = set(), 0
    for phi in range(N):
        if phi in seen: continue
        orbits += 1; stack = [phi]; seen.add(phi)
        while stack:
            p = stack.pop()
            for c in cs:
                q = act(c, p)
                if q not in seen: seen.add(q); stack.append(q)
    print(f'g = {g}: {N} homomorphisms; "kept by T_c exactly when phi(c) = 0" holds for every phi and c: {rule}; kept by every Twist: {len(kept)} (2^g = {1 << g}), the same as those that vanish on every waist: {kept == vanish}; orbits of the homomorphisms: {orbits} (2^(g+1)-1 = {(1 << (g + 1)) - 1})')
