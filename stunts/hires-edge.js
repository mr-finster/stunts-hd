// The painted line along both edges of a road, a little in from the grass, as real roads have it: added to the game's own shapes as
// the HD view reads them (hires-view.js, shapeOnce), as the detailed models are and under the same switch: flat faces in the
// shape's own geometry, so no draw more. Looks only: the game never sees it.
// By one formula for all pieces, from the shape's own faces: the outline of all its road faces together, seen from above, but for
// where it runs on, over the tile's border, into the next piece. The line keeps its distance from that outline and its width, its
// corners mitred, and ends exactly on the tile's border, measured along it: every piece's line ends in the same two points, and they
// meet. On a road that climbs or leans it is laid down on each face it crosses. None beside a wide curve's red and white kerb,
// none on dirt and ice, which nobody paints.
// Far off it melts into the tarmac before it is thinner than a dot or two on the screen, or it would flicker: its faces have the
// road's own colour, and the paint comes on in the material (hires-material.js, PAINT), by how wide it is there on the screen.
'use strict';
(function (root) {
  const { facePlane, planeOf } = root.StuntsGeom;
  // THE LOOK, all of it, in the game's units (a road is 240 wide):
  const LOOK = {
    inset: 9, width: 6, colour: [0.8, 0.8, 0.74],   // from the road's edge to the line; its width (the yellow one's is 4); its paint
    melt: [0.4, 2.2],   // thinner on the screen than the second, in dots, it begins to melt into the road; at the first it is gone (at 3.5 and 1.5 it ended in the middle of a corner, and came on there a stretch at a time)
    over: true,         // on over ramps, bridges, elevated and banked roads too (false: on the ground only, thinning out on the first THIN units of what climbs)
  };
  const THIN = 240;     // (how long a line is that thins out to nothing, where a loop, a pipe or a corkscrew begins)
  const ROAD = { 19: 1, 25: 1, 28: 1 }, DECK = { 22: 1, 23: 1 }, KERB = { 127: 1, 128: 1 };   // (the game's materials: tarmac, dirt, ice; see-through decks; a wide curve's red and white kerb)
  // (by the game's own names. HIGH: roads that climb, lean or stand high, FOOT: only their first stretch is road, TOP: only the level road up at their end, NONE: pipes and loops)
  const HIGH = new Set(['ramp', 'sram', 'brid', 'elrd', 'elsp', 'selr', 'sest', 'bank', 'rban', 'lban', 'btur', 'rdup']), FOOT = new Set(['spip', 'vcor']), TOP = new Set(['lco0', 'rco0']), NONE = new Set(['pipe', 'hpip', 'pip2', 'loop']);
  const near = (a, b) => Math.abs(a - b) < 0.6, same = (p, q) => near(p[0], q[0]) && near(p[1], q[1]), len = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]), at = (p, q, k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
  const area = P => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
  const turned = P => area(P) < 0 ? P.slice().reverse() : P;
  // a face as the triangles it is drawn in, seen from above, [x, z, y] each corner (its outline is no help: one that is not convex is drawn a little larger)
  const tris = t => { const L = []; for (let k = 0; k < t.length; k += 9) { const P = turned([0, 3, 6].map(j => [t[k + j], t[k + j + 2], t[k + j + 1]])); if (area(P) > 1) L.push(boxed(P)); } return L; };
  const boxed = P => { P.box = [0, 1].map(k => [Math.min(...P.map(p => p[k])), Math.max(...P.map(p => p[k]))]); return P; };
  // (its plane, from the largest of them: its first three corners may lie in a row, but for a rounding)
  const planeBy = L => { let b = null, m = 0; for (const P of L) { const a = Math.abs(area(P)); if (a > m) { m = a; b = P; } } return b && planeOf(b.map(v => [v[0], v[2], v[1]])); };
  // (a level face with corners turned in, the wide split's: drawn as a fan from its first corner it reached over its own outline, a sliver
  // of tarmac on the far side of the kerb. Cut into triangles that keep to it)
  function within(p) {
    const t = p.tri, y = t[1], V = []; for (let k = 0; k < t.length; k += 9) for (const j of k ? [6] : [0, 3, 6]) V.push([t[k + j], t[k + j + 2]]);
    const w = Math.sign(area(V)), A = (a, b, c) => area([a, b, c]) * w; let back = 0; for (let k = 1; k < V.length - 1; k++) back = Math.min(back, A(V[0], V[k], V[k + 1])); if (back > -500) return;
    const out = []; for (let k = 0, no = 0; V.length > 2 && no < V.length;) { const n = V.length, a = V[k % n], i = (k + 1) % n, b = V[i], c = V[(k + 2) % n];
      if (A(a, b, c) < 0 || V.some(v => v !== a && v !== b && v !== c && A(a, b, v) > 0 && A(b, c, v) > 0 && A(c, a, v) > 0)) { k++; no++; continue; }
      for (const v of [a, b, c]) out.push(v[0], y, v[1]); V.splice(i, 1); no = 0; k %= V.length; }
    if (V.length < 3) p.tri = new Float32Array(out);
  }
  // (how far a point is inside the side pq of a face, to its left)
  const left = (p, q, x, z) => ((q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0])) / (len(p, q) || 1);
  const inside = (P, x, z, e = 0) => x >= P.box[0][0] - e && x <= P.box[0][1] + e && z >= P.box[1][0] - e && z <= P.box[1][1] + e && P.every((p, i) => { const q = P[(i + 1) % P.length]; return len(p, q) < 8 || left(p, q, x, z) >= -e; });   // (sides too short to tell their way by left out)
  const toSeg = (x, z, p, q) => { const l = len(p, q), t = l ? Math.max(0, Math.min(1, ((x - p[0]) * (q[0] - p[0]) + (z - p[1]) * (q[1] - p[1])) / l / l)) : 0; return len([x, z], at(p, q, t)); };

  // The outline of the faces in `lie` together, in parts: { P: points in a row, the road to their left, ends: [what the first is, what the last is] }
  // 'border': on the tile's border, 'kerb': a kerb begins there, 'open': the road goes on as something else, 'round': closed. all: every road-coloured face, those without a line too
  function chains(lie, all, kerbs, edge, two) {
    const S = [], pts = [], X = lie.concat(kerbs), out = [], on = p => p.some(v => near(Math.abs(v), edge));
    for (const P of X) for (const p of P) if (!pts.some(q => same(p, q))) pts.push(p);
    for (const P of lie) for (let i = 0; i < P.length; i++) {
      const p = P[i], q = P[(i + 1) % P.length], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz); if (l < 0.6) continue;
      if ([0, 1].some(k => near(p[k], q[k]) && (near(Math.abs(p[k]), edge) || two && Math.abs(p[k]) < 6))) continue;   // (across the road, on the tile's border or in the middle of a loop's two tiles)
      // (cut where another face's corner lies on it, or another face's side crosses it)
      const cut = [0, 1]; for (const v of pts) if (toSeg(v[0], v[1], p, q) < 0.6) cut.push(((v[0] - p[0]) * dx + (v[1] - p[1]) * dz) / l / l);
      for (const Q of X) if (Q !== P && [0, 1].every(j => Q.box[j][0] <= Math.max(p[j], q[j]) && Q.box[j][1] >= Math.min(p[j], q[j]))) for (let k = 0; k < Q.length; k++) { const a = Q[k], b = Q[(k + 1) % Q.length], ex = b[0] - a[0], ez = b[1] - a[1], d = dx * ez - dz * ex; if (Math.abs(d) < 1e-6 * l) continue; const t = ((a[0] - p[0]) * ez - (a[1] - p[1]) * ex) / d, u = ((a[0] - p[0]) * dz - (a[1] - p[1]) * dx) / d; if (u > 0 && u < 1) cut.push(t); }
      const T = cut.filter(t => t >= 0 && t <= 1).sort((a, b) => a - b);
      for (let k = 0; k + 1 < T.length; k++) {
        if ((T[k + 1] - T[k]) * l < 0.6) continue; const m = at(p, q, (T[k] + T[k + 1]) / 2), x = d => m[0] + dz / l * d, z = d => m[1] - dx / l * d;   // (d outside it: to the right)
        if (all.some(Q => Q !== P && inside(Q, x(2), z(2), 1)) || kerbs.some(Q => inside(Q, x(2), z(2)) || inside(Q, x(-2), z(-2)))) continue;   // (nor beside a kerb, or under one, at a wide split)
        const A = at(p, q, T[k]), B = at(p, q, T[k + 1]); if (!S.some(s => same(s[0], A) && same(s[1], B))) S.push([A, B]);
      }
    }
    const what = p => on(p) ? 'border' : kerbs.some(Q => Q.some((a, i) => toSeg(p[0], p[1], a, Q[(i + 1) % Q.length]) < 2)) ? 'kerb' : 'open';
    while (S.length) {
      const P = S.pop(); for (let more = true; more;) { more = false; for (let i = 0; i < S.length; i++) { const s = S[i]; if (same(P[P.length - 1], s[0])) P.push(s[1]); else if (same(P[0], s[1])) P.unshift(s[0]); else continue; S.splice(i, 1); more = true; break; } }
      const round = P.length > 3 && same(P[0], P[P.length - 1]); if (round) P.pop();
      for (let i = P.length - (round ? 1 : 2); i >= (round ? 0 : 1) && P.length > 2; i--) if (toSeg(...P[i], P[(i + P.length - 1) % P.length], P[(i + 1) % P.length]) < 0.3) P.splice(i, 1);   // (corners that are none left out)
      out.push({ P, ends: round ? ['round', 'round'] : [what(P[0]), what(P[P.length - 1])] });
    }
    return out;
  }
  // Every piece is drawn a little larger, to lap over the next (hires-view.js: buildWorld)
  const LAP = 1.006;
  // each point of a part moved d out from the road (to the right). flush: it ends right on the border as drawn, not lapping over: where
  // a curve's line comes to the border at a slant, the two showed side by side as a spur
  function moved({ P, ends }, d, edge, flush) {
    const n = P.length, N = P.map((p, i) => { const q = P[(i + 1) % n], l = len(p, q) || 1; return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l]; });
    return P.map((p, i) => {
      const a = i || ends[0] === 'round' ? N[(i + n - 1) % n] : null, b = i === n - 1 && ends[1] !== 'round' ? null : N[i];
      if (a && b) { const k = Math.max(0.2, 1 + a[0] * b[0] + a[1] * b[1]); return [p[0] + (a[0] + b[0]) / k * d, p[1] + (a[1] + b[1]) / k * d]; }
      const m = a || b; if (ends[a ? 1 : 0] !== 'border') return [p[0] + m[0] * d, p[1] + m[1] * d];
      // (on the border: along it, and from where every road's edge is there, 120 from its middle: a pipe's begins 5 narrower)
      const x = near(Math.abs(p[0]), edge) ? 1 : 0, mid = Math.round(p[x] / 512) * 512, r = p.slice(); r[x] = (Math.abs(Math.abs(p[x] - mid) - 120) < 6 ? mid + Math.sign(p[x] - mid) * 120 : p[x]) + Math.sign(m[x]) * d;
      if (edge > 1000) r[x] += mid / LAP - mid; if (flush) r[1 - x] = Math.sign(p[1 - x]) * (edge / LAP + 0.3); return r;   // (as trued has the road's own points)
    });
  }
  // the stretch of a part next to one of its ends (e: 0 its first, 1 its last), no longer than l
  function stretch(c, e, l) {
    const P = e ? c.P.slice().reverse() : c.P.slice(), R = [P[0]];
    for (let i = 1; i < P.length && l > 0.5; i++) { const d = len(P[i - 1], P[i]); R.push(d > l ? at(P[i - 1], P[i], l / d) : P[i]); l -= d; }
    return e ? { P: R.reverse(), ends: ['open', c.ends[1]] } : { P: R, ends: [c.ends[0], 'open'] };
  }
  // how wide the line is beside each point (0..1): to a point at an open end; a corner put in where that begins
  function thinned(c) {
    const P = c.P, W = P.map(() => 1), whole = P.reduce((a, p, i) => i ? a + len(P[i - 1], p) : 0, 0);
    for (const e of [1, 0]) {
      if (c.ends[e] !== 'open') continue; if (!e) { P.reverse(); W.reverse(); }
      const T = Math.min(THIN, whole * (c.ends[1 - e] === 'open' ? 0.5 : 1)); let l = 0, k = P.length - 1; W[k] = 0;
      while (k > 0) { const d = len(P[k], P[k - 1]); if (l + d >= T - 0.5) { if (l + d > T + 0.5) { P.splice(k, 0, at(P[k], P[k - 1], (T - l) / d)); W.splice(k, 0, 1); } break; } l += d; k--; W[k] = Math.min(W[k], l / T); }
      if (!e) { P.reverse(); W.reverse(); }
    }
    return W;
  }
  // the part of a flat piece, seen from above, that lies over a face
  function over(Q, F) {
    for (let i = 0; i < F.length && Q.length; i++) { const a = F[i], b = F[(i + 1) % F.length], R = []; if (len(a, b) < 0.01) continue;
      for (let k = 0; k < Q.length; k++) { const p = Q[k], q = Q[(k + 1) % Q.length], s = left(a, b, ...p) + 0.01, t = left(a, b, ...q) + 0.01; if (s >= 0) R.push(p); if (s < 0 !== t < 0) R.push(at(p, q, s / (s - t))); }
      Q = R; }
    return Q.filter((p, k) => len(p, Q[(k + 1) % Q.length]) > 0.02);
  }

  // A piece of two by two tiles is drawn larger from its own middle: where it meets the
  // next, half a tile aside, its road stood 3 units further out: a notch in every line. Its points on the tile's border set back by as much
  function trued(prims) {
    for (const p of prims) for (let k = 0, t = p.tri; k < t.length; k += 3) for (const [a, b] of [[0, 2], [2, 0]]) if (near(Math.abs(t[k + a]), 1024)) { const m = Math.round(t[k + b] / 512) * 512; if (Math.abs(m) < 1000) t[k + b] += m / LAP - m; }
  }
  function run(name, { prims, bb }) {
    const high = HIGH.has(name), foot = FOOT.has(name), top = TOP.has(name), edge = Math.max(-bb[0], -bb[2], bb[3], bb[5]) > 640 ? 1024 : 512, two = /^(loo|lco|rco|vcor)/.test(name);
    if (edge > 1000 && prims.some(p => p.mat in ROAD)) trued(prims);
    const lie = [], all = [], kerbs = [], faces = []; let mat = 0, flat = null, rank = 0, lo = 1e9, hi = -1e9;
    for (const p of prims) {
      if (!p.poly || !p.plane || !p.tri.length || p.added) continue;
      if (p.mat in KERB) { kerbs.push(...tris(p.tri)); continue; }
      if (!(p.mat in ROAD || p.mat in DECK)) continue;
      if (p.mat in ROAD && p.level) within(p); const T = tris(p.tri), pl = planeBy(T); if (!pl) continue; const ny = Math.abs(pl.n[1]), y0 = Math.min(...T.map(P => Math.min(...P.map(v => v[2])))), y1 = Math.max(...T.map(P => Math.max(...P.map(v => v[2])))); all.push(...T);
      if (!(high ? ny > 0.5 : p.mat in ROAD && (foot ? ny > 0.3 : ny > 0.999 && (top ? y0 > 100 : y1 < 1)))) continue;
      lie.push(...T); if (p.mat in ROAD) mat = p.mat; else mat = mat || 19; flat = flat || p; rank = Math.max(rank, p.rank); lo = Math.min(lo, y0); hi = Math.max(hi, y1);
      if (high || foot || top) {   // (the face whole where it is even and has no corner turned in, else each of its triangles)
        const V = []; for (let k = 0; k < p.tri.length; k += 9) for (const j of k ? [6] : [0, 3, 6]) V.push([p.tri[k + j], p.tri[k + j + 2], p.tri[k + j + 1]]);
        const F = boxed(turned(V)), n = pl.n, even = V.every(v => Math.abs(n[0] * v[0] + n[1] * v[2] + n[2] * v[1] - pl.d) < 0.05) && F.every((v, i) => left(v, F[(i + 1) % F.length], ...F[(i + 2) % F.length]) > -0.05);
        for (const P of even ? [F] : T) faces.push({ p, P, pl: even ? pl : planeBy([P]) });
      }
    }
    if (!lie.length) return;
    const up = (R, pl) => R.map(v => [v[0], (pl.d - pl.n[0] * v[0] - pl.n[2] * v[1]) / pl.n[1], v[1]]);
    // (a banked corner's road, set back at the border, stands a little higher there: its last yellow dash laid down on it anew, or it went under)
    if (name === 'btur') for (const q of prims) if (q.decal && q.poly && q.mat === 21 && q.tri.length > 8 && Math.min(q.tri[0], q.tri[2]) < -860) {
      const T = tris(q.tri), tri = []; for (const Q of T) for (const { P, pl } of faces) { const R = over(Q, P); if (R.length > 2 && Math.abs(area(R)) > 0.2) for (let k = 1, V = up(R, pl); k < V.length - 1; k++) tri.push(...V[0], ...V[k], ...V[k + 1]); }
      if (tri.length) q.tri = new Float32Array(tri);
    }
    const flush = !foot && !top && name !== 'gwro' && (!high || name === 'sest');   // (the rest run straight on, or nearly, and some are not drawn larger, a divided road's end on a hilltop beside a ramp among them; and on what leans the next piece's road may lie a hair higher where it laps over, and hid the last of a line that ended before it)
    if (mat !== 19) return;
    const np = prims.length, from = LOOK.inset, to = from + LOOK.width; let added = 0;
    // (a flat piece of it on the face p: lit as that is and seen from where it is; and how far across the line each corner is, for its width on the screen)
    const lay = (Q, U, p) => {
      const plane = planeOf(Q); if (!plane) return; let f3 = p.one && p.f3, n = plane.n; if (!f3 || Math.abs(f3[1][0] * n[0] + f3[1][1] * n[1] - f3[1][2] * n[2]) < 0.99) { f3 = facePlane(Q); if (f3[1][1] > 0) f3 = facePlane([Q[1], Q[0], Q[2]]); }   // (never seen from under a bridge. The road's own facing plane only where it is right: it is told from three corners, and where they lie nearly in a row it stands upright, and the line went missing)
      const tri = [], across = []; for (let k = 1; k < Q.length - 1; k++) for (const j of [0, k, k + 1]) { tri.push(...Q[j]); across.push((p.slope ? -2 : -5) - U[j]); }
      prims.push({ added: 1, mat: p.mat, f3, cull1: 0, cull2: 0, one: 1, lofs: null, wheel: null, idx: np + added++, level: true, tri: new Float32Array(tri), c: Object.assign(p.c.slice(0, 3), { pat: p.pat }), poly: true, rank: rank + 1, plane, box: plane.box, pat: p.pat, decal: false, slope: p.slope, across, canopy: true });
    };
    for (const c of chains(lie, all, kerbs, edge, two)) {
      // (on what is only a foot, or with none on what climbs: the first stretch from the border, on the ground)
      const low = p => faces.some(({ P, pl }) => inside(P, ...p, 1) && Math.abs((pl.d - pl.n[0] * p[0] - pl.n[2] * p[1]) / pl.n[1]) < 1);
      for (const part of foot || !LOOK.over && high && name !== 'rdup' ? [0, 1].filter(e => c.ends[e] === 'border' && low(c.P[e ? c.P.length - 1 : 0])).map(e => stretch(c, e, THIN)) : [c]) {
        const W = thinned(part), A0 = moved(part, -from, edge, flush), B0 = moved(part, -to, edge, flush), A = A0.map((p, i) => at(p, B0[i], 0.5 - W[i] / 2)), B = A0.map((p, i) => at(p, B0[i], 0.5 + W[i] / 2)), n = part.P.length;
        for (let i = 0; i < (part.ends[0] === 'round' ? n : n - 1); i++) {
          const j = (i + 1) % n, Q = [A[i], A[j], B[j], B[i]].filter((p, k, L) => !same(p, L[(k + 1) % L.length])); if (Q.length < 3) continue;
          const u = p => { const a = Math.abs(left(A[i], A[j], ...p)), b = Math.abs(left(B[i], B[j], ...p)); return a + b > 0.01 ? a / (a + b) : 0.5; };
          if (hi - lo < 1) lay(Q.map(p => [p[0], lo, p[1]]), Q.map(u), flat);
          else for (const { p, P, pl } of faces) { const R = over(turned(Q), P); if (R.length > 2 && Math.abs(area(R)) > 0.15) lay(up(R, pl), R.map(u), p); }
        }
      }
    }
    return prims.length > np;
  }
  root.StuntsEdge = {
    LOOK, of: name => name && name[0] !== 'z' && !NONE.has(name) ? name : null,   // (z: the game's own simple shapes for the distance, never drawn here)
    // (one that fails leaves the game's model as it was)
    run(name, sh) {
      const { prims } = sh, n = prims.length;
      try {
        if (!run(name, sh)) return;
        const top = prims[n].rank; for (let k = 0; k < n; k++) { const p = prims[k]; if (p.mat in KERB && p.level) p.rank = Math.max(p.rank, top + 1); }   // (a kerb lies over the line, where a wide split's begins)
      } catch (e) { prims.length = n; console.warn('edge ' + name + ': ' + e.message); }
    },
  };
})(window);
