// Detailed models, nature and landmarks (trees, palms, cacti, the windmill, boats and ships, the tennis court): recipes by the shape's name (see hires-detail.js)
'use strict';
(function (D) {
  // the fir: two tiers for the one cone, as four-sided and no taller, wider or lower; two sides of each in the palette's darker
  // green, as the trunk's are in its darker brown (all four were one green: a cut-out)
  D.add('tree', b => {
    const lit = b.like(4), dim = 2, under = 109;
    b.drop([4, 5, 6, 7]);
    for (const [w, y, v, h] of [[60, 100, 24, 205], [46, 180, 0, 300]]) {   // half the width at the foot, its height; the same at the top
      for (const s of [-1, 1]) {
        const x = [[s * w, y, -w], [s * w, y, w]], z = [[-w, y, s * w], [w, y, s * w]];
        if (v) { x.push([s * v, h, v], [s * v, h, -v]); z.push([v, h, s * v], [-v, h, s * v]); } else { x.push([0, h, 0]); z.push([0, h, 0]); }
        b.poly(x, lit, { out: [s, 0.3, 0] }); b.poly(z, dim, { out: [0, 0.3, s] });
      }
      b.quad([-w, y, -w], [w, y, -w], [w, y, w], [-w, y, w], under, { out: [0, -1, 0] });
    }
  }, { n: 8 });

  // the windmill: a door in a pale frame at its foot, front and back, and a window on each of four sides, each higher than the last
  D.add('wind', b => {
    for (const i of [0, 15]) { b.panel(i, 0.08, 0, 0.92, 0.92, b.like(16)); b.panel(i, 0.24, 0, 0.76, 0.78, 63); }
    for (const [i, v] of [[16, 0.16], [23, 0.3], [31, 0.44], [24, 0.58]]) b.panel(i, 0.33, v, 0.67, v + 0.14, 27, { win: 1 });
  }, { n: 97 });

  // the fishing boat: a red band round the hull at the waterline, cut from the hull's own triangles (its sides are not
  // quite flat: a flat band sank into them, and ended in a point short of the bow)
  D.add('boat', b => {
    const H = 26, red = 4;
    for (const { pts, n } of b.faces.slice(0, 7)) for (let k = 1; k < pts.length - 1; k++) {
      const T = [pts[0], pts[k], pts[k + 1]], P = [];
      T.forEach((p, i) => { const q = T[(i + 1) % 3]; if (p[1] <= H) P.push(p); if (p[1] < H !== q[1] < H) { const t = (H - p[1]) / (q[1] - p[1]); P.push(p.map((v, j) => v + (q[j] - v) * t)); } });
      if (P.length > 2) b.poly(P, red, { out: n, rank: 1 });
    }
  }, { n: 46 });

  // the tennis court: the net's white tape and its two posts
  D.add('tenn', b => {
    for (const s of [-1, 1]) b.quad([-150, 24, 0], [150, 24, 0], [150, 30, 0], [-150, 30, 0], 15, { out: [0, 0, s] });
    for (const x of [-150, 150]) b.box(x - 4, 0, -4, x + 4, 34, 4, 15, { cols: { 'x-': 18, 'x+': 18 } });
  }, { n: 11 });
})(window.StuntsDetail);
