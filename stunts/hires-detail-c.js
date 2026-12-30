// Detailed models, road furniture (the start and finish gate, signs, billboards, pylons, barriers, tunnels, bridges): recipes by the shape's name (see hires-detail.js)
'use strict';
(function (D) {
  // (the start and finish gate keeps the game's plain white banner)

  // the blocks across the road: red and white, seen sooner; not a unit larger, a car hits them
  D.add('barr', b => {
    b.recolour([0, 2, 6, 8], 17); b.recolour([1, 3, 7, 9], 15);
    for (const i of [0, 1, 2, 3, 6, 7, 8, 9]) for (const u of [0, 0.4, 0.8]) b.panel(i, u, 0, u + 0.2, 1, 37);
  }, { n: 12 });

  // the tunnel: two lamps a tile under the roof, between its seams; its mouths as the game has them
  D.add('tunn', b => {
    for (const z of [-251, 251]) b.quad([-28, 144, z - 45], [28, 144, z - 45], [28, 144, z + 45], [-28, 144, z + 45], 66, { out: [0, -1, 0], glow: 1 });
  }, { n: 26 });

  // the corkscrew: the red wall at each end that turns the cars up it, a sheet in the game: a thin edge at its outer end, its top
  // and its other side. The sheet itself stays: among its faces, in the corkscrew, only what the game draws is drawn, and it was gone
  D.add('vcor', b => {
    const red = b.like(25), top = [0.86, 0.2, 0.15], dark = [0.45, 0, 0];
    for (const s of [1, -1]) b.prism([[-60 * s, -512 * s], [0, 0], [-69 * s, -511 * s]], 'y', 0, 117, red, { ends: top, cols: [null, red, dark] });
  }, { n: 29 });

  // the drawbridge: a mast each side holding the cables up, on the outside of the deck's walls (none on the ground: a car
  // off the road drives through there), and a bar across, far over the road
  D.add('brid', b => {
    const pale = b.like(0), mid = b.like(6), dark = b.like(8), z0 = 441, z1 = 459, y = 800;
    for (const s of [-1, 1]) b.box(Math.min(s * 120, s * 138), 416, z0, Math.max(s * 120, s * 138), y, z1, mid, { cols: { 'x-': pale, 'x+': pale, 'y+': dark, 'y-': dark } });
    b.box(-120, 752, z0, 120, 780, z1, mid, { skip: 'x- x+', cols: { 'y+': pale, 'y-': dark } });
  }, { n: 17 });

  // the divided road: its tree as the track's others (hires-detail-b.js, 'tree'): two tiers for the one cone, two sides darker
  D.add('wroa', b => {
    const lit = b.like(23), dim = 2, under = 109;
    b.drop([23, 24, 25, 26]);
    for (const [w, y, v, h] of [[60, 112, 24, 211], [46, 187, 0, 300]]) {   // half the width at the foot, its height; the same at the top
      for (const s of [-1, 1]) {
        const x = [[s * w, y, -w], [s * w, y, w]], z = [[-w, y, s * w], [w, y, s * w]];
        if (v) { x.push([s * v, h, v], [s * v, h, -v]); z.push([v, h, s * v], [-v, h, s * v]); } else { x.push([0, h, 0]); z.push([0, h, 0]); }
        b.poly(x, lit, { out: [s, 0.3, 0] }); b.poly(z, dim, { out: [0, 0.3, s] });
      }
      b.quad([-w, y, -w], [w, y, -w], [w, y, w], [-w, y, w], under, { out: [0, -1, 0] });
    }
  }, { n: 27 });

  // where the road divides: the island's nose in red and white, as the kerbs of the corners are; its flashing sign as it was
  D.add('gwro', b => {
    b.recolour([5, 7], 15);
    for (const s of [-1, 1]) for (const t of [0, 0.4, 0.8]) {
      const p = [s * 120 * t, 168 + 166 * t], q = [s * 120 * (t + 0.2), 168 + 166 * (t + 0.2)];
      b.quad([p[0], 0, p[1]], [q[0], 0, q[1]], [q[0], 24, q[1]], [p[0], 24, p[1]], 37, { out: [s * 0.81, 0, -0.59] });
    }
  }, { n: 24 });
})(window.StuntsDetail);
