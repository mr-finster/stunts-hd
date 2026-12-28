// The dashboard in widescreen: what lies beside the game's picture, out to the window's sides, painted in the game's own
// dots and the car's own colours. A dial, a vent or a box the picture's edge cuts through is finished with its own other
// half, or its neighbour's; there the dash ends, and a door follows, its ledge falling away from the road as it comes past.
// Everything is taken from the dashboard's own picture as the game holds it in memory (no needles, wheel or gear stick on it).
'use strict';
(function (root) {
  // Each car, l the left side and r the right, columns counted from that side's own edge (0) inwards (319: the other edge):
  //   s: [from, to] ... columns laid outwards one after another, either way round; [from, to, y0, y1]: in those rows only
  //   p: [from, to] the plain surface the dash goes on with, to and fro, n columns more; r: the same for the roof
  //   f: [y0, y1, x, y, w, h] ... rows (as they are at the edge) of bare stuff instead, from that piece of the picture (own: each row from its own row there)
  //   g: [x, y, w, h] the door's stuff; door: 0 none, the dash's own line goes on down; wall: where there is no room for the doors, that stuff from this row down
  //   t: [y, slope] ... lines that run aslant at the edge go on so; w: the open car's front wheels, see below
  // A car that isn't here (an add-on): find, below
  const CARS = {
    ANSX: { l: { s: [[0, 8]], p: [7, 1], g: [0, 150, 9, 30] }, r: { s: [[48, 33], [74, 85]], p: [86, 88], n: 3, g: [311, 150, 9, 30] } },
    AUDI: { l: { s: [[0, 6, 130, 153], [13, 13, 130, 153], [11, 22], [297, 305]], p: [306, 318], n: 8, g: [8, 137, 26, 18] }, r: { p: [1, 13], n: 12, g: [2, 137, 40, 18] } },
    COUN: { l: { s: [[37, 9, 0, 178], [26, 16, 178, 200], [283, 290, 178, 200], [283, 292, 178, 200], [292, 306]], p: [306, 306], n: 0, r: [0, 3], g: [317, 151, 3, 8] }, r: { p: [0, 1], n: 6, r: [1, 7], g: [0, 151, 3, 8] } },
    FGTO: { l: { s: [[0, 8]], p: [7, 1], n: 8, g: [0, 145, 10, 30] }, r: { s: [[15, 20], [76, 86]], p: [309, 319], n: 4, g: [20, 140, 40, 35] } },
    JAGU: { l: { s: [[0, 0, 0, 142], [29, 28, 142, 200], [288, 319, 142, 200]], p: [319, 319], n: 2, g: [232, 178, 30, 8] }, r: { p: [0, 0], r: [1, 8], n: 6, g: [40, 178, 50, 8], wall: 146 } },
    LANC: { l: { p: [274, 280], n: 12, g: [274, 134, 7, 14] }, r: { s: [[27, 45]], p: [44, 39], n: 2, g: [39, 134, 7, 14] } },
    LM02: { l: { s: [[1, 5], [245, 268]], p: [262, 268], n: 0, g: [262, 147, 8, 40] }, r: { s: [[29, 21], [41, 56]], p: [55, 49], n: 2, g: [50, 147, 8, 40] } },
    P962: { l: { p: [0, 2], n: 26, t: [[135, .125], [161, .19]], f: [[138, 160, 2, 142, 38, 10]], g: [2, 142, 38, 10] }, r: { p: [2, 3], n: 3, t: [[135, .125], [163, .25]], f: [[138, 160, 2, 142, 38, 10]], g: [2, 142, 38, 10] } },
    PC04: { l: { p: [0, 1], n: 3, t: [[130, 0], [144, .17]], f: [[150, 200, 12, 165, 3, 3]], g: [262, 133, 40, 8] }, r: { s: [[35, 25], [58, 65]], p: [66, 66], n: 1, g: [17, 133, 40, 8] } },
    PMIN: { l: { p: [1, 1], door: 0, t: [[145, .125], [169, .3]], w: [28, 55, 145, .125], f: [[170, 200, 0, 170, 9, 30]], own: 1 }, r: { p: [1, 1], door: 0, t: [[145, .125], [169, .3]], w: [28, 55, 145, .125], f: [[170, 200, 0, 170, 9, 30]], own: 1 } },
    VETT: { l: { s: [[5, 0, 141, 158], [5, 0, 141, 158], [5, 3, 141, 158]], p: [0, 0], n: 8, f: [[141, 158, 265, 165, 4, 25]], t: [[162, 0], [168, 1.6]], g: [265, 165, 4, 25] }, r: { p: [1, 1], n: 2, f: [[164, 194, 3, 165, 8, 6]], g: [51, 165, 4, 25] } },
  };
  const EYE = 96;   // (the height of the eye: a door's lines run to it, at the picture's middle)
  const mix = (u, y) => { let h = Math.imul(u + 7, 374761393) ^ Math.imul(y + 13, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return (h ^ h >>> 16) >>> 0; };
  const fro = (i, w) => { if (w < 2) return 0; const q = 2 * w - 2, k = i % q; return k < w ? k : q - k; };
  const lum = v => (v & 255) * .3 + (v >> 8 & 255) * .59 + (v >> 16 & 255) * .11;

  // The dashboard's picture in the game's memory: { pic: 320x200 colours, -1 see-through, top, roof, sig }, or null
  // (sure: the race's own picture shows, the car is all there; one read at another time, perhaps while it was being loaded, is read once more then)
  let had = null;
  function read(mem, D, S, code, sure = true) {
    if (S.stdaresptr == null) return null;
    const w16 = a => mem[a] | mem[a + 1] << 8, p = (D << 4) + S.stdaresptr, seg = w16(p + 2), b = (seg << 4) + w16(p); if (!seg) return null;
    const n = w16(b + 4); if (n < 1 || n > 64) return null;
    let sig = code + ':' + b; const at = {};
    for (let i = 0; i < n; i++) { const a = b + 6 + i * 4, id = String.fromCharCode(mem[a], mem[a + 1], mem[a + 2], mem[a + 3]); if (!/^(dash|dast|dasm|roof)$/.test(id)) continue;
      const o = a + n * 4, s = at[id] = b + 6 + n * 8 + (w16(o) | w16(o + 2) << 16); let h = 0; for (let k = 0; k < 400; k += 3) h = Math.imul(h, 31) + mem[s + k] | 0; sig += id + s + ':' + h; }
    if (had && had.sig === sig && (had.sure || !sure)) return had;
    if (!at.dash) return null;
    // (its dots in runs: a count and a colour, or under 0 so many colours as they are)
    const dots = s => { const w = w16(s), h = w16(s + 2), N = w * h, o = new Uint8Array(N); if (w !== 320 || h < 1 || h > 200) return null;
      let q = s + 16, i = 0; while (i < N) { const c = mem[q++] << 24 >> 24; if (!c) break; if (c > 0) { const v = mem[q++]; for (let k = 0; k < c && i < N; k++) o[i++] = v; } else for (let k = 0; k < -c && i < N; k++) o[i++] = mem[q++]; }
      return i < N ? null : { h, y: w16(s + 10), o }; };
    const pic = new Int16Array(64000).fill(-1), d = dots(at.dash), up = at.dast && at.dasm && dots(at.dast), m = up && dots(at.dasm), roof = at.roof && dots(at.roof); if (!d || d.y + d.h > 200) return null;
    if (roof) for (let i = 0; i < roof.o.length; i++) pic[i] = roof.o[i];
    for (let i = 0; i < d.o.length; i++) pic[d.y * 320 + i] = d.o[i];
    if (up && m) for (let i = 0; i < up.o.length; i++) if (m.o[i] !== 255) pic[up.y * 320 + i] = up.o[i];
    had = made(pic, sig, code); had.sure = sure; return had;
  }
  function made(pic, sig, code) { let top = 199, roof = 0; while (top > 60 && (pic[(top - 1) * 320] >= 0 || pic[(top - 1) * 320 + 319] >= 0)) top--; while (roof < 60 && pic[roof * 320] >= 0) roof++; return { pic, sig, code, top, roof }; }

  // A car nobody has looked at, both sides at once: what the edge cuts through is laid out once more the other way round (it
  // gets its other half), as far as the nearest column with few hard steps down it, the plain surface the dash ends on; then the
  // door, of the evenest piece there is, the same on both sides. An open car (no roof strip) has none: its lines go on as they run
  function find(P, rgb) {
    const { top } = P, L = (x, y) => lum(rgb[P.pic[y * 320 + x]] || 0), sides = [0, 1].map(right => (x, y) => L(right ? 319 - x : x, y));
    const near = []; for (let i = 0; i < 360; i++) near.push(sides[i & 1](i % 45, top + 8 + (i * 7) % (190 - top))); const mid = Math.max(45, near.sort((a, b) => a - b)[180]);
    let g = [0, top + 10, 8, 8], gs = 1e9; for (let x = 0; x < 312; x += x === 60 ? 180 : 4) for (let y = top + 8; y < 190; y += 3) { let s = 0, l = 0; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const v = L(x + i, y + j); l += v; if (i) s += Math.abs(v - L(x + i - 1, y + j)); if (j) s += Math.abs(v - L(x + i, y + j - 1)); } l /= 64; if (l < 24) continue; s = s / 40 + Math.abs(l - mid) * .25; if (s < gs) { gs = s; g = [x, y, 8, 8]; } }
    const [l, r] = sides.map((L, right) => {
      const see = (x, y) => P.pic[y * 320 + (right ? 319 - x : x)] >= 0, first = x => { let y = top; while (y < 199 && !see(x, y)) y++; return y; };
      if (!P.roof) { const t = []; for (let y = Math.min(top, 187); y < 188; y += 8) { let best = 0, bd = 1e9; for (let s = 0; s < .45; s += .03125) { let d = s * 60; for (let k = 4; k < 20; k += 4) for (let j = 0; j < 12; j++) d += Math.abs(L(0, y + j) - L(k, Math.round(y + j - s * k))); if (d < bd) { bd = d; best = s; } } t.push([y + 6, best]); } return { p: [0, 0], door: 0, t }; }
      let bx = 0, bs = 1e9, past = 0; for (let x = 0; x < 48; x++) { let y = 199; while (y > 170 && P.pic[y * 320 + (right ? 319 - x : x)] === 0) y--; if (y === 170 && x > 2) break;   // (the steering wheel's place, left empty)
        let s = Math.max(0, x - 8) * .12 + Math.max(0, 8 - x) * .3 + past * .06; for (let y = top + 4; y < 200; y++) { const k = Math.abs(L(x, y) - L(x, y - 1)); if (k > 30) s++; if (k > 80) s++; if (Math.abs(L(x, y) - L(x + 1, y)) > 40) past++; } if (s < bs - .01) { bs = s; bx = x; } }
      // (round things cut well off their middle, a sliver of a dial or most of a lamp, would come out as a lens or a pair: the door stands right there)
      const odd = (x, y) => Math.abs(L(x, y) - L(bx, y)) > 30; let lens = 0; for (let y = top + 6; y < 199; y++) { if (!odd(0, y)) continue; const a = y; while (y < 199 && odd(0, y)) y++; const h = y - a; if (h < 3 || h > 40) continue; let w = 0, most = h; for (; w < bx; w++) { let n = 0; for (let k = Math.max(top, a - 3); k < Math.min(200, y + 3); k++) if (odd(w, k)) n++; if (!n) break; most = Math.max(most, n); } if (w < h * .45 && h > 7) lens += 2; else if (w < 2.7 * h && most > 1.8 * h) lens++; }
      if (lens > 1) bx = 0;
      const a = (first(0) - first(24)) / 24;
      let ra = 0, rs = 1e9; for (let x = 0; x < 12; x++) { let s = x * 4; for (let i = 0; i < 6; i++) for (let y = 0; y < P.roof; y++) s += Math.abs(L(x + i, y) - L(x + i + 1, y)); if (s < rs) { rs = s; ra = x; } }   // (the roof's evenest piece near the edge: no upright line in it laid out again and again)
      return { r: [ra, ra + 6], s: [[0, bx]], p: [bx, bx], q: [bx, Math.max(0, bx - 9)], n: 0, t: [[0, a >= .05 && a < .5 ? a : 0]], g: right ? [319 - g[0] - 7, g[1], 8, 8] : g }; });
    return { l, r };
  }

  const found = (P, rgb) => { const k = rgb.join(); if (P.under !== k) { P.under = k; P.sides = find(P, rgb); } return P.sides; };   // (kept, for these colours)

  // One side's m columns, 0 the one at the picture: m x 200 colours, -1 see-through
  function side(P, rgb, right, m) {
    const out = new Int16Array(m * 200).fill(-1), at = (x, y) => P.pic[y * 320 + (right ? 319 - x : x)], both = CARS[P.code] || found(P, rgb), car = both[right ? 'r' : 'l'], { top, roof } = P;
    const put = (u, y, c) => { if (u >= 0 && u < m && y >= 0 && y < 200) out[u * 200 + y] = c; };
    // a colour about k times as bright: another of its own row of sixteen in the game's palette
    const memo = new Map(), shade = (c, k, d = 1) => { if (c < 16 || c > 207) { if (c === 0 || k * d === 1) return c; const v = rgb[c]; for (let i = 16; i < 208; i++) if (rgb[i] === v) { c = i; break; } if (c < 16) c = 27; } if (k * d === 1) return c; const id = (c * 200 + Math.round(k * 100)) * 200 + Math.round(d * 100); if (memo.has(id)) return memo.get(id);
      const want = lum(rgb[c]) * k * d, a = c & ~15; let best = c, bd = 1e9; for (let i = a; i < a + 16; i++) { const d = Math.abs(lum(rgb[i]) - want); if (d < bd) { bd = d; best = i; } } if (k < .6 && best === c) best = 0; memo.set(id, best); return best; };
    // a piece of the picture as bare stuff: little blocks of it, three dots by two, from anywhere in it; a stray dot of another colour left out
    const stuff = new Map(), bare = (g, u, v, own) => { const [x, y, w, h] = g; let s = stuff.get(g);
      if (!s) { const n = new Map(); s = []; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const c = at(x + i, y + j); s.push(c); n.set(c, (n.get(c) || 0) + 1); } const most = [...n].sort((a, b) => b[1] - a[1])[0][0]; s = s.map(c => n.get(c) < s.length * .05 ? most : c); stuff.set(g, s); }
      const U = Math.floor(u / 3), a = mix(U, v >> 1); return s[(own ? v - y : (a >>> 12) % Math.max(1, h - 1) + (h > 1 ? v & 1 : 0)) * w + (w > 3 ? a % (w - 2) + u - 3 * U : fro(u, w))]; };
    // ---- the dash, laid flat: each row's columns outwards
    let p = car.p || [0, 1]; const F = car.f || [], T = car.t || [[0, 0]];
    const rows = car => Array.from({ length: 200 }, (_, y) => { const l = []; for (const [a, b, y0 = 0, y1 = 200] of car.s || []) if (y >= y0 && y < y1) for (let x = a; ; x += Math.sign(b - a)) { l.push(x); if (x === b) break; } return l; }), ends = car => Math.max(...rows(car).map(l => l.length)) + (car.n || 0), row = rows(car), e = ends(car);
    const flat = (u, y) => { const l = row[y]; if (u < l.length) return at(l[u], y); if (u >= e && y >= car.wall) return bare(car.g, u, y); for (const f of F) if (y >= f[0] && y < f[1]) return bare(f.g || (f.g = f.slice(2)), u, y, car.own); return at(p[0] + Math.sign(p[1] - p[0]) * fro(u - l.length, Math.abs(p[1] - p[0]) + 1), y); };
    const slope = y => { let i = 0; while (i < T.length - 1 && y > T[i + 1][0]) i++; const [a, s] = T[i], n = T[i + 1]; return n && y > a ? s + (n[1] - s) * (y - a) / (n[0] - a) : s; }, bend = u => 24 * (Math.max(0, u - 28) / 200) ** 2;
    // (the open car's front wheels, behind its body: level, w: [the near end's first column, its last, the row at the edge
    // where the body begins, its slope]; the far end is the near one the other way round)
    if (car.w) { const [a, b, y1, sl] = car.w, l = []; for (let x = 0; x < a; x++) l.push(x); for (let x = a; x >= 0; x--) l.push(x); for (let x = a; x <= b; x++) l.push(x);
      l.forEach((x, u) => { let c = -1; const ye = Math.floor(y1 - sl * x) - 1; for (let y = top; y < 200; y++) { if (y < ye) c = at(x, y); if (c >= 0) put(u, y, c); } }); }
    const none = car.door === 0 || m - Math.max(ends(both.l), ends(both.r)) < 6, E = none ? m : Math.min(m, e);   // (a narrow window with no room for one of the doors: neither, the dash's plain surface goes on)
    if (none && car.q) p = car.q;   // (a car found by find: several columns of it, one alone would come out as level streaks)
    for (let u = 0; u < E; u++) { let was = -1; for (let ys = car.w ? car.w[2] : top; ys < 200; ys++) { const y = Math.round(ys + slope(ys) * (u + 1 + (car.own || 0)) + bend(u)), c = flat(u, ys); if (c < 0) continue; for (let k = was < 0 ? y : Math.min(was + 1, y); k <= y; k++) put(u, k, c); was = y; } }
    // (further from the road it gets darker, shade by shade, no hard edge between two: dots of both; light stuff more so)
    const dim = (u, y, k) => 1 - (1 - Math.exp(-u / 90)) * k + ((mix(u, y) & 15) / 15 - .5) * .09 * Math.min(1, u / 12);
    // ---- the door: the dash's own first rows go on as its ledge, a rest for the arm, a pull; its lines run to the eye's height at the middle
    if (!none) { const G = car.g, T0 = top + slope(top) * e + bend(e), k1 = .7 / (160 + e), ink = 31, CAP = 6, pull = Math.min(16, m - e - 22);   // (the pull whole in the window, or none)
      let l0 = 0; for (let i = 0; i < 48; i++) l0 += lum(rgb[bare(G, i, i)]) / 48; const dark = l0 < 40, light = l0 > 115, hi = light ? [.8, .9, .78, .66, .54] : [1.2, 1.5, 1.12, .82, .7], deep = light ? .5 : .35;   // (light stuff: shaded further down, or its rest for the arm would be white)
      for (let u = E; u < m; u++) { const f = 1 + k1 * (u - e); let d = 1; const sh = (c, k) => shade(c, k, d);
        for (let y = top; y < 200; y++) { const v = Math.floor((y + .5 - EYE) / f + EYE - T0); if (v < 0) continue;
          const w = u - e - Math.floor(v * .12), g = bare(G, u, y); let c; d = dim(u - e, y, deep);
          if (v < CAP) c = sh(flat(u, top + v), 1);
          else if (w < 0) c = w === -1 ? 0 : sh(flat(u, Math.min(199, top + v)), .7);
          else if (v === CAP || v === 36) c = dark ? 0 : ink;
          else if (v < 27) c = sh(g, w === 0 ? hi[0] : hi[3]);
          else if (v === 27) c = sh(g, hi[1]);
          else if (v < 36) c = sh(g, hi[2]);
          else c = sh(g, v < 39 ? .5 : hi[4]);
          const q = w - pull; if (pull > 5 && q >= 0 && q <= 18 && v >= 13 && v <= 20 && !((q === 0 || q === 18) && (v === 13 || v === 20))) c = v === 13 || q === 0 ? 0 : v === 20 ? sh(g, hi[1]) : sh(g, .5);
          put(u, y, c); } } }
    // ---- the roof, bending up off the screen
    const r = car.r || [0, 7]; for (let u = 0; u < m; u++) { const up = Math.round(bend(u)); for (let y = 0; y + up < roof; y++) put(u, y, at(r[0] + fro(u, r[1] - r[0] + 1), y + up)); }
    return out;
  }
  root.StuntsCockpit = { read, made, side, CARS };
})(typeof window !== 'undefined' ? window : globalThis);
