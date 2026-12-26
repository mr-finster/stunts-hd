// More parts on the track's models (the Effects menu's "Detailed models"): windows, sills, a chimney, in the game's own
// flat facets and colours, added to the game's shape as the HD view reads it from memory (hires-view.js, shapeOnce). They go
// into the shape's own geometry, so into its shadows, its mirror in the water and its place in the track, with no draw more.
// Looks only: the game never sees them. Recipes are kept by the shape's four-letter name in the game's shape files, in
// hires-detail-a.js to -d.js, each run once when its shape is read (once for each paint job):
//
//   StuntsDetail.add('barn', b => { b.windows(4, 3, 1, 20); b.box(-10, 200, -10, 10, 240, 10, b.like(2)); }, { n: 31 });
//
// n: how many primitives the shape has; with another number (another version's shape) it is left as it is.
// Units and axes are the shape's own: x across, y up, z along, a track tile 1024 wide from -512 to 512.
// Colours: a number, the palette's; b.like(i), as the shape's face i (with its paint job, and see-through where it is);
// b.mat(n), the game's material n. Faces are told by their place in the game's list, or by a test: f => f.n[1] > 0.9.
//   b.faces               the game's faces: { i, pts, n (outwards), c, lo, hi, mat, kind }, kind 'face', 'line', 'ball' or 'point'
//   b.poly(pts, c, o)     a flat convex face. o.out: which way it faces, [x, y, z] (then seen from there only); without it,
//                         from both sides. o.win: a window, lit at night, o.glow: a lamp, always lit (hires-light.js; what has the
//                         game's own glass's colour is a window anyway)
//   b.quad(p, q, r, s, c, o)
//   b.box(x0, y0, z0, x1, y1, z1, c, o)   o.skip: sides left out, as 'y- z+' (the bottom at the ground always is);
//                         o.cols: sides in other colours, { 'y+': 25 }; without x- and x+ etc. of their own, c
//   b.prism(profile, axis, from, to, c, o)   a convex outline drawn out along 'x', 'y' or 'z': [z, y], [x, z] or [x, y] pairs;
//                         o.ends: the two ends' colour (null: none), o.cols: each side's, by its first point's place
//   b.panel(i, u0, v0, u1, v1, c)   a rectangle laid on face i: u from its left to its right as seen from outside, v from its
//                         foot to its top, 0..1 over its extent
//   b.windows(i, across, up, c, o)   rows of them: o.u, o.v the part of the face they fill ([0.1, 0.9]), o.w, o.h how much of
//                         its cell each takes (0.6), o.skip(col, row): true to leave one out
//   b.slab(i, u0, v0, u1, v1, d, c, o)   as a panel, standing d out from the face, with its edges (o.edge: their colour)
//   (on a face the game has facing in, or both ways the wrong way round, o.back: its other side)
//   b.on(i)               face i's own frame: { at(u, v, d) -> a point d out from it, w, h: its size, n }
//   b.line(p, q, c, w)    a wire or pole, w wide (it never goes thinner than the game's lines on screen); 8 triangles
//   b.recolour(which, c), b.drop(which)   the game's own faces
// What lies flat on another face is ranked over it, as the game's decals are, and does not flicker far off.
'use strict';
(function (root) {
  const { facePlane, planeOf, dot, line } = root.StuntsGeom, R = new Map();
  const EDGE = { 'x-': [-1, 0, 0], 'x+': [1, 0, 0], 'y-': [0, -1, 0], 'y+': [0, 1, 0], 'z-': [0, 0, -1], 'z+': [0, 0, 1] };
  function builder(sh) {
    const { prims, bb } = sh, np = prims.length;
    const same = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 0.01;
    const faces = prims.map((p, i) => {
      const pts = []; for (let k = 0; k < p.tri.length; k += 3) { const v = [p.tri[k], p.tri[k + 1], p.tri[k + 2]]; if (!pts.some(q => same(q, v))) pts.push(v); }
      const f3 = p.f3 && p.f3[1], n = f3 ? [-f3[0], -f3[1], f3[2]].map(v => v || 0) : null;   // (outwards: the game's corners run the other way round, facePlane's normal points in; mirrored back)
      const ext = f => [0, 1, 2].map(k => pts.length ? f(...pts.map(v => v[k])) : 0);
      return { i, pts, n, c: p.c, mat: p.mat, one: p.one, pat: p.pat, lo: ext(Math.min), hi: ext(Math.max), kind: p.poly ? 'face' : p.lofs ? (pts.length > 8 ? 'line' : 'point') : 'ball' };
    });
    const get = i => { const f = faces[i]; if (!f || !f.n) throw new Error('no face ' + i); return f; };
    const col = c => {
      if (Array.isArray(c)) return c.pat == null ? Object.assign(c.slice(), { pat: 0xFFFF, mat: null }) : c;
      if (!(c >= 0 && c < 256)) throw new Error('no colour ' + c);
      return Object.assign([0, 1, 2].map(k => sh.pal[c * 3 + k] / 63), { pat: 0xFFFF, mat: null });   // (null: no material of the game's; 0 is one, black, its windows by night: hires-light.js)
    };
    // (one more than the highest rank of the faces it lies on, those it shares some area with, and flat on them)
    function lay(P, plane) {
      let on = null;
      const lo = [0, 1, 2].map(k => Math.min(...P.map(v => v[k]))), hi = [0, 1, 2].map(k => Math.max(...P.map(v => v[k])));
      for (const q of prims) {
        if (!q.plane || q.pat === 0 || !q.tri.length || Math.abs(dot(q.plane.n, plane.n)) < 0.999 || on && q.rank < on.rank) continue;
        if (P.some(v => Math.abs(dot(q.plane.n, v) - q.plane.d) > 1)) continue;
        if ([0, 1, 2].some(k => Math.abs(plane.n[k]) < 0.7 && (lo[k] > q.box[k][1] - 0.5 || hi[k] < q.box[k][0] + 0.5))) continue;
        on = q;
      }
      return on;
    }
    const b = {
      faces, bb, paint: sh.paint, mat: n => { const c = sh.color(n); return Object.assign(c.slice(0, 3), { pat: c.pat, mat: n }); },
      like: i => { const p = prims[i]; if (!p) throw new Error('no face ' + i); return Object.assign(p.c.slice(0, 3), { pat: p.pat, mat: p.mat }); },
      poly(P, c, o = {}) {
        c = col(c); P = P.map(v => v.slice());
        let plane = planeOf(P); if (!plane) return b;
        const on = o.rank == null ? lay(P, plane) : null;
        if (on) { for (const v of P) { const e = dot(on.plane.n, v) - on.plane.d; for (let k = 0; k < 3; k++) v[k] -= e * on.plane.n[k]; } plane = planeOf(P) || plane; }
        let f3 = facePlane(P); const u = o.out;
        if (u && f3[1][0] * u[0] + f3[1][1] * u[1] - f3[1][2] * u[2] > 0) { P.reverse(); f3 = facePlane(P); }
        const tri = []; for (let k = 1; k < P.length - 1; k++) tri.push(...P[0], ...P[k], ...P[k + 1]);
        prims.push({ added: 1, mat: c.mat, f3, cull1: 0, cull2: 0, one: u ? 1 : 0, lofs: null, wheel: null, idx: np + prims.added++, level: Math.abs(plane.n[1]) > 0.95, tri: new Float32Array(tri), c, poly: true,
          rank: o.rank != null ? o.rank : on ? on.rank + 1 : 0, plane, box: plane.box, pat: c.pat, decal: false, win: o.win, glow: o.glow });
        return b;
      },
      quad: (p, q, r, s, c, o) => b.poly([p, q, r, s], c, o),
      box(x0, y0, z0, x1, y1, z1, c, o = {}) {
        const X = [x0, x1], Y = [y0, y1], Z = [z0, z1], skip = (o.skip || '') + (y0 <= bb[1] + 1 ? ' y-' : ''), cols = o.cols || {};
        for (const s in EDGE) {
          if (skip.includes(s)) continue;
          const e = s[1] === '+' ? 1 : 0, P = s[0] === 'x' ? [[X[e], y0, z0], [X[e], y0, z1], [X[e], y1, z1], [X[e], y1, z0]] : s[0] === 'y' ? [[x0, Y[e], z0], [x1, Y[e], z0], [x1, Y[e], z1], [x0, Y[e], z1]] : [[x0, y0, Z[e]], [x1, y0, Z[e]], [x1, y1, Z[e]], [x0, y1, Z[e]]];
          b.poly(P, cols[s] != null ? cols[s] : c, { out: EDGE[s] });
        }
        return b;
      },
      prism(prof, axis, from, to, c, o = {}) {
        const at = (p, t) => axis === 'x' ? [t, p[1], p[0]] : axis === 'y' ? [p[0], t, p[1]] : [p[0], p[1], t], n = prof.length, cols = o.cols || {};
        const m = [0, 1].map(k => prof.reduce((a, p) => a + p[k], 0) / n), mid = at(m, 0);
        for (let k = 0; k < n; k++) {
          if (cols[k] === null) continue;
          const p = prof[k], q = prof[(k + 1) % n], w = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], a = at(w, 0);
          // (outwards: square to the side, away from the middle)
          const d = [q[1] - p[1], p[0] - q[0]], s = d[0] * (w[0] - m[0]) + d[1] * (w[1] - m[1]) < 0 ? -1 : 1, z = at([0, 0], 0), t = at([d[0] * s, d[1] * s], 0);
          b.poly([at(p, from), at(q, from), at(q, to), at(p, to)], cols[k] != null ? cols[k] : c, { out: t.map((v, i) => v - z[i]) });
        }
        if (o.ends !== null) for (const [t, s] of [[Math.min(from, to), -1], [Math.max(from, to), 1]]) b.poly(prof.map(p => at(p, t)), o.ends != null ? o.ends : c, { out: at([0, 0], s) });
        return b;
      },
      // face i's own frame: at(u, v, d), its width and height in units
      on(i, back) {
        const f = get(i), n = back ? f.n.map(v => -v) : f.n, N = [n[0], n[1], -n[2]], up0 = Math.abs(N[1]) > 0.95 ? [0, 0, -1] : [0, 1, 0], h = dot(up0, N);
        let up = up0.map((v, k) => v - h * N[k]); const l = Math.hypot(...up); up = up.map(v => v / l);
        const rt = [up[1] * N[2] - up[2] * N[1], up[2] * N[0] - up[0] * N[2], up[0] * N[1] - up[1] * N[0]];
        const M = f.pts.map(p => [p[0], p[1], -p[2]]), S = M.map(p => dot(p, rt)), U = M.map(p => dot(p, up)), D = dot(M[0], N);
        const s0 = Math.min(...S), s1 = Math.max(...S), t0 = Math.min(...U), t1 = Math.max(...U);
        return { n, w: s1 - s0, h: t1 - t0, at(u, v, d = 0) { const s = s0 + (s1 - s0) * u, t = t0 + (t1 - t0) * v; return [0, 1, 2].map(k => (rt[k] * s + up[k] * t + N[k] * (D + d)) * (k === 2 ? -1 : 1)); } };
      },
      panel(i, u0, v0, u1, v1, c, o = {}) { const f = b.on(i, o.back); return b.poly([f.at(u0, v0), f.at(u1, v0), f.at(u1, v1), f.at(u0, v1)], c, Object.assign({ out: f.n }, o)); },
      windows(i, nx, ny, c, o = {}) {
        const [u0, u1] = o.u || [0, 1], [v0, v1] = o.v || [0, 1], w = o.w || 0.6, h = o.h || 0.6, du = (u1 - u0) / nx, dv = (v1 - v0) / ny;
        for (let r = 0; r < ny; r++) for (let k = 0; k < nx; k++) if (!(o.skip && o.skip(k, r))) { const u = u0 + du * (k + 0.5), v = v0 + dv * (r + 0.5); b.panel(i, u - du * w / 2, v - dv * h / 2, u + du * w / 2, v + dv * h / 2, c, { back: o.back }); }
        return b;
      },
      slab(i, u0, v0, u1, v1, d, c, o = {}) {
        const f = b.on(i, o.back), e = o.edge != null ? o.edge : c, a = [f.at(u0, v0), f.at(u1, v0), f.at(u1, v1), f.at(u0, v1)], z = [f.at(u0, v0, d), f.at(u1, v0, d), f.at(u1, v1, d), f.at(u0, v1, d)];
        b.poly(z, c, { out: f.n });
        const m = f.at((u0 + u1) / 2, (v0 + v1) / 2);
        for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; b.poly([a[k], a[j], z[j], z[k]], e, { out: a[k].map((v, q) => (v + a[j][q]) / 2 - m[q]) }); }
        return b;
      },
      line(p, q, c, w = 0.6) {
        c = col(c); const tri = [], ofs = []; line(tri, p, q, ofs, w);
        prims.push({ added: 1, mat: c.mat, f3: null, cull1: 0, cull2: 0, one: 0, lofs: new Float32Array(ofs.flat()), wheel: null, idx: np + prims.added++, level: false, tri: new Float32Array(tri.flat()), c, poly: false, rank: 1, plane: null, box: null, pat: c.pat, decal: false });
        return b;
      },
      recolour(w, c) { c = col(c); for (const i of which(w)) prims[i] = Object.assign({}, prims[i], { c, pat: c.pat, lc: null }); return b; },
      drop(w) { for (const i of which(w)) prims[i] = Object.assign({}, prims[i], { tri: new Float32Array(0), pat: 0, lofs: null, plane: null }); return b; },   // (its place in the list kept: the game's faces are known by theirs)
    };
    const which = w => typeof w === 'function' ? faces.filter(w).map(f => f.i) : [].concat(w).map(i => { if (!prims[i] || i >= np) throw new Error('no face ' + i); return i; });
    prims.added = 0;
    return b;
  }
  root.StuntsDetail = {
    recipes: R,
    add(name, fn, o = {}) { R.set(name, { name, fn, n: o.n }); },
    of: name => name && R.get(name) || null,
    // (one that fails, or meets another version's shape, leaves the game's model as it was)
    run(d, sh) {
      const { prims } = sh; if (d.n != null && prims.length !== d.n) return;
      const was = prims.slice();
      try { d.fn(builder(sh), sh); } catch (e) { prims.length = 0; prims.push(...was); console.warn('detail ' + d.name + ': ' + e.message); }
    },
  };
})(window);
