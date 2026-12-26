// Detailed models, the stunt pieces (loop, corkscrews, ramps, jumps, elevated roads, pipes, slalom blocks) and the terrain's edges: recipes by the shape's name (see hires-detail.js)
'use strict';
(function (D) {
  // (ramps, the solid elevated road and the pipes keep the game's plain sides)
  // the elevated road's pillars were thin sheets: made square, inwards (their outsides stay), with a beam across each pair
  D.add('elrd', b => {
    const c = b.like(11), dark = b.mat(33), X = 120, W = 40, BEAM = 400;
    for (const m of [-256, 256]) {
      for (const s of [-1, 1]) {
        const x0 = Math.min(s * X, s * (X - W)), x1 = Math.max(s * X, s * (X - W));
        for (const e of [-1, 1]) b.quad([x0, 0, m + e * 25], [x1, 0, m + e * 25], [x1, 450, m + e * 25], [x0, 450, m + e * 25], c, { out: [0, 0, e] });
        b.quad([s * (X - W), 0, m - 25], [s * (X - W), 0, m + 25], [s * (X - W), BEAM, m + 25], [s * (X - W), BEAM, m - 25], dark, { out: [-s, 0, 0] });
      }
      b.box(-X + W, BEAM, m - 25, X - W, 450, m + 25, c, { skip: 'x- x+ y+', cols: { 'y-': dark } });
    }
  }, { n: 13 });
  // the loop: a kerb standing out from both edges of the ribbon, on its outside only (from the road it is seen just
  // through the ribbon, and it begins from nothing at the ground, beside the way in), in the corkscrew's two colours by turns
  const RIM = 30;
  D.add('loop', b => {
    const cols = [b.mat(32), b.mat(31)], mid = 487;
    for (const half of [0, 12]) for (const side of [0, 1]) {
      const E = [];
      for (let k = 0; k < 6; k++) {
        const P = b.faces[half + k * 2].pts, lo = Math.min(...P.map(p => p[1])), row = f => P.filter(f).sort((a, c) => a[0] - c[0]), A = row(p => p[1] === lo), B = row(p => p[1] !== lo);
        if (!k) E.push(A[side ? A.length - 1 : 0]);
        E.push(B[side ? B.length - 1 : 0]);
      }
      const out = E.map((p, k) => { const l = Math.hypot(p[1] - mid, p[2]), r = k ? RIM : 0; return [p[0], p[1] + (p[1] - mid) / l * r, p[2] + p[2] / l * r]; });
      for (let k = 0; k < 6; k++) b.poly(k ? [E[k], E[k + 1], out[k + 1], out[k]] : [E[0], E[1], out[1]], cols[k & 1], { rank: 1 });
    }
  }, { n: 24 });
})(window.StuntsDetail);
