// Detailed models, buildings (office blocks, barns, houses, gas stations, shops): recipes by the shape's name (see hires-detail.js)
'use strict';
(function (D) {
  // the office block: windows on its one bare back, between the front's lines, and strips down its sides; a brown rim round
  // the roof, the lift's housing on it, and a door
  D.add('offi', b => {
    const glass = b.like(1), wall = b.like(0), light = b.like(11), roof = b.like(13), H = 550, W = 200;
    for (const [x0, x1] of [[-175, -75], [-50, 50], [75, 175]]) for (const y of [100, 250, 400]) b.quad([x0, y, W], [x1, y, W], [x1, y + 100, W], [x0, y + 100, W], glass, { out: [0, 0, 1] });
    for (const x of [-W, W]) for (const y of [100, 250, 400]) b.quad([x, y, -150], [x, y, 150], [x, y + 100, 150], [x, y + 100, -150], glass, { out: [x, 0, 0] });
    // (flush with the walls, no overhang: a few units' made a hairline of shadow, broken up far off)
    b.box(-W, H, -W, W, H + 28, -W + 18, roof, { skip: 'y-' }); b.box(-W, H, W - 18, W, H + 28, W, roof, { skip: 'y-' });
    for (const s of [-1, 1]) b.box(Math.min(s * W, s * (W - 18)), H, -W + 18, Math.max(s * W, s * (W - 18)), H + 28, W - 18, roof, { skip: 'y- z- z+' });
    b.box(-90, H, 20, 40, H + 60, 120, wall, { skip: 'y-', cols: { 'x-': light, 'x+': light, 'y+': roof } });
    b.quad([-40, 0, -W], [40, 0, -W], [40, 75, -W], [-40, 75, -W], glass, { out: [0, 0, -1] });
  }, { n: 14 });

  // the barn: the thin outlines of its doors made bold boards (fewer triangles than the lines were), the same behind; white
  // boards up the corners and along the gables, framed windows down the sides, a turret on the ridge
  D.add('barn', b => {
    const white = b.like(1), dark = b.like(7), side = b.like(13), roof = b.like(16), Z = 150;
    b.drop([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    for (const z of [-Z, Z]) {
      const o = { out: [0, 0, z] }, f = (P, c) => b.poly(P.map(([x, y]) => [x, y, z]), c, o), r = (x0, y0, x1, y1, c) => f([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], c);
      for (const s of [-1, 1]) {   // (the gable's outline, and the same 14 further in)
        const O = [[150, 0], [150, 250], [100, 350], [0, 425]], I = [[136, 0], [136, 246.7], [89, 340.8], [0, 407.5]];
        for (let k = 0; k < 3; k++) f([O[k], O[k + 1], I[k + 1], I[k]].map(([x, y]) => [x * s, y]), white);
      }
      r(-90, 0, 90, 180, side); r(-90, 0, -80, 180, white); r(80, 0, 90, 180, white); r(-80, 170, 80, 180, white);
      for (const s of [-1, 1]) f([[-80 * s, 0], [-68 * s, 0], [80 * s, 170], [68 * s, 170]], white);
      r(-58, 242, 58, 338, white); r(-50, 250, 50, 330, dark);
    }
    for (const x of [-Z, Z]) {
      const r = (z0, y0, z1, y1, c) => b.quad([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], c, { out: [x, 0, 0] });
      r(-150, 0, -136, 250, white); r(136, 0, 150, 250, white);
      for (const z of [-80, 0, 80]) { r(z - 27, 83, z + 27, 157, white); r(z - 20, 90, z + 20, 150, dark); }
    }
    b.box(-26, 400, -26, 26, 455, 26, white, { skip: 'y-', cols: { 'x-': 20, 'x+': 20 } });
    b.prism([[-26, 455], [26, 455], [0, 480]], 'z', -26, 26, roof, { ends: white, cols: { 0: null } });
  }, { n: 19 });

  // the gas station: its blank walls. A door and windows behind, one window each side, a red band round them; a cooler on the
  // flat part of the roof, and the pumps' dials
  D.add('gass', b => {
    const glass = b.like(4), door = b.like(3), red = b.like(1), grey = b.like(13), light = b.like(0);
    for (const [x0, x1] of [[-170, -70], [100, 230]]) b.quad([x0, 50, 80], [x1, 50, 80], [x1, 110, 80], [x0, 110, 80], glass, { out: [0, 0, 1] });
    b.quad([-200, 20, 80], [260, 20, 80], [260, 36, 80], [-200, 36, 80], red, { out: [0, 0, 1] });
    b.quad([0, 0, 80], [60, 0, 80], [60, 110, 80], [0, 110, 80], door, { out: [0, 0, 1] });
    for (const x of [-200, 260]) {
      const o = { out: [x, 0, 0] }, r = (z0, y0, z1, y1, c) => b.quad([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], c, o);
      r(-45, 50, 45, 110, glass); r(-80, 20, 80, 36, b.like(19));
    }
    b.box(165, 160, -10, 225, 190, 50, grey, { skip: 'y-', cols: { 'z-': light, 'z+': light } });
    for (const x of [-80, 0]) for (const z of [-260, -240]) b.quad([x - 6, 24, z], [x + 6, 24, z], [x + 6, 35, z], [x - 6, 35, z], b.like(3), { out: [0, 0, z + 250] });
  }, { n: 52 });

  // the diner: windows and a back door in its three blank walls, a chimney; and the slit under the roof behind, where
  // the front's windows showed through, shut
  D.add('rest', b => {
    const glass = b.like(3), door = b.like(5), side = b.like(13), back = b.like(15);
    for (const x of [-180, 180]) {
      b.quad([x, 44, -60], [x, 44, 60], [x, 134, 60], [x, 134, -60], glass, { out: [x, 0, 0] });
      b.quad([x, 162, -100], [x, 162, 100], [x, 166.5, 100], [x, 166.5, -100], side, { out: [x, 0, 0] });
      b.poly([[x, 162, 100], [x, 167.8, 100], [0, 248, 100]], back, { out: [0, 0, 1] });   // (up to the roof, seen from behind only: from above it would show through)
    }
    for (const [x0, y0, x1, y1, c] of [[-150, 60, -50, 134, glass], [50, 0, 110, 112, door]]) b.quad([x0, y0, 100], [x1, y0, 100], [x1, y1, 100], [x0, y1, 100], c, { out: [0, 0, 1] });
    b.box(70, 190, 30, 110, 262, 70, side, { skip: 'y-', cols: { 'z-': b.like(0), 'z+': back, 'y+': door } });
  }, { n: 59 });
})(window.StuntsDetail);
