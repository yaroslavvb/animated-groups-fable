# The charts of o

Click or drag anywhere inside the Beltrami–Klein disc of the modular orbifold $23\infty = \mathrm{PSL}(2,\mathbb{Z})\backslash\mathbb{H}^2$ to select a flat torus parameterization $\tau = x + i y \in \mathbb{H}^2$, and watch its 2D Voronoi lattice pattern and unfolding 3D torus update together.

- **GitHub Pages:** https://yaroslavvb.github.io/animated-groups-fable/the-charts-of-o.html
- **Spacesheep:** https://spacesheep.dev/@yaroslavvb/the-charts-of-o

## What it shows

- **Left (`23∞ · Klein disc`):** The modular tiling of $\mathbb{H}^2$ in the Beltrami–Klein disc centered at $\tau = i$ (`P2`, the square torus) with $\tau = \infty$ (`R∞`, the cusp) at the top and `Q3` ($\tau = \frac{1}{2} + i\frac{\sqrt{3}}{2}$, the hexagonal torus) at $(\frac{1}{2}, 0)$. The standard keyhole fundamental domain $\mathcal{F} = \{|\tau| \ge 1, |\operatorname{Re}\tau| \le \frac{1}{2}\}$ is an exact straight-sided triangle; the dashed purple curve traces the slice from *The twist of o* ($\tau(t) = t + i\frac{\sqrt{3}}{2}$). When $\tau$ leaves $\mathcal{F}$, a dashed geodesic chord connects the reduced shape $\tau_0 \in \mathcal{F}$ to the chosen coordinate chart $\tau = g(\tau_0)$.
- **Middle (`Flat plane`):** The $\mathrm{PSL}(2,\mathbb{Z})$-invariant Voronoi honeycomb and rigid comma pattern of the constant-area flat torus lattice $\Lambda(\tau) = \mathbb{Z}\frac{1}{\sqrt{y}}(1, 0) + \mathbb{Z}\frac{1}{\sqrt{y}}(x, y)$, anchored at a $T$-invariant Voronoi vertex so full Dehn twists $T^{\pm 1}$ keep the entire wallpaper fixed while only shearing the outlined parallelogram tile $[0, 1]^2$ (blue loop, amber cut, and purple twist).
- **Right (`Torus o`):** The same pattern mapped rigidly onto a 3D torus (as in *The twist of o*), so full Dehn twists $T^{\pm 1}$ keep the pattern fixed on the torus and cut tube while winding only the amber cut; the Unfold slider cuts along the loop into the tube and unrolls along the amber cut onto the exact flat tile shown in the middle pane.

## Verification

```bash
node standalone/the-charts-of-o/check.mjs
```
