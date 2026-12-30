// Geometry helpers for the HD view (hires-view.js): a shape's primitives turned into triangles (lines, spheres,
// cylinders, welded polygons), planes and normals, decals fitted to their faces, a crashed car's crumpling, the
// original's view sectors and stipple masks, Scale2x. Plain arrays in and out; nothing here knows the scene.
'use strict';
(function (root) {
  const T = root.THREE;
  // the original's facing test looks at a polygon's first three corners only (is_facing_camera): a twisted
  // polygon (the corkscrew's road) faces the camera as a whole or not at all. Its plane, mirrored-z:
  // the first corner and the normal of the first three, per vertex as attributes f0 and fn.
  function facePlane(P) {
    const a = [P[0][0], P[0][1], -P[0][2]], b = [P[1][0], P[1][1], -P[1][2]], c = [P[2][0], P[2][1], -P[2][2]];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
    return [a, n.map(x => x / l)];
  }
  // (the check in tools/gaps.mjs, for one face: rays from points on it out of its back; one that gets out to open air
  // (or down to the ground well away) meeting no face drawn as seen from there means a camera there sees its back.
  // They start just in front of it: a face back to back with it, drawn the other way, stops them). All such faces' places in prims.
  // (most of the time a track takes to be made ready: so without a new list for every ray, and the view's sector, one for each way, known beforehand)
  function backShows(prims) {
    const F = [];
    let ground = Infinity;
    for (const p of prims) {
      if (!p.poly || p.decal || !p.tri || p.tri.length < 9) continue;
      const t = p.tri;
      for (let k = 0; k + 8 < t.length; k += 9) {
        const a = [t[k], t[k + 1], -t[k + 2]], e1 = [t[k + 3] - a[0], t[k + 4] - a[1], -t[k + 5] - a[2]], e2 = [t[k + 6] - a[0], t[k + 7] - a[1], -t[k + 8] - a[2]];
        F.push({ a, e1, e2, p, one: p.one && p.f3 ? 1 : 0, fn: p.f3 && p.f3[1] });
        ground = Math.min(ground, a[1], t[k + 4], t[k + 7]);
      }
    }
    const drawn = (q, d, i) => !q.one || dot(q.fn, d) < 0 || (-d[1] <= 0 && ((q.p.cull2 >>> (31 - SECTOR[i])) & 1));
    // (how far along the ray from o the way d it meets the face q; -1: it doesn't)
    const hit = (o, d, q) => {
      const [d0, d1, d2] = d, { a, e1, e2 } = q, p0 = d1 * e2[2] - d2 * e2[1], p1 = d2 * e2[0] - d0 * e2[2], p2 = d0 * e2[1] - d1 * e2[0], det = e1[0] * p0 + e1[1] * p1 + e1[2] * p2; if (Math.abs(det) < 1e-9) return -1;
      const t0 = o[0] - a[0], t1 = o[1] - a[1], t2 = o[2] - a[2], u = (t0 * p0 + t1 * p1 + t2 * p2) / det; if (u < -1e-4 || u > 1 + 1e-4) return -1;
      const q0 = t1 * e1[2] - t2 * e1[1], q1 = t2 * e1[0] - t0 * e1[2], q2 = t0 * e1[1] - t1 * e1[0], v = (d0 * q0 + d1 * q1 + d2 * q2) / det; if (v < -1e-4 || u + v > 1 + 1e-4) return -1;
      const t = (e2[0] * q0 + e2[1] * q1 + e2[2] * q2) / det; return t > 1e-3 ? t : -1;
    };
    const stopped = (f, p, d, i, tg) => { for (const r of F) if (r.p !== f) { const t = hit(p, d, r); if (t > 0 && t < tg && drawn(r, d, i)) return true; } return false; };
    const shows = f => {
      let n = 0;
      for (const q of F) {
        if (q.p !== f) continue;
        for (const [u, v] of [[1 / 3, 1 / 3], [0.1, 0.1], [0.8, 0.1], [0.1, 0.8]]) {
          const p = [0, 1, 2].map(k => q.a[k] + q.e1[k] * u + q.e2[k] * v - q.fn[k] * 0.05);
          if (p[1] < ground + 1) continue;
          for (let i = 0; i < SPHERE.length; i++) {
            const d = SPHERE[i]; if (dot(d, q.fn) <= 0.05 || drawn(q, d, i)) continue;
            const tg = d[1] < 0 ? (p[1] - ground) / -d[1] : Infinity;
            if (tg >= 40 && !stopped(f, p, d, i, tg) && ++n >= 3) return true;
          }
        }
      }
      return false;
    };
    return prims.flatMap((p, i) => p.one && p.f3 && shows(p) ? i : []);
  }
  const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const SPHERE = (() => { const n = 96, out = []; for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y), f = i * Math.PI * (3 - Math.sqrt(5)); out.push([r * Math.cos(f), y, r * Math.sin(f)]); } return out; })();
  const SECTOR = SPHERE.map(d => viewSector(-d[0], -d[1], d[2]));   // (each one's view sector, looked at against it)
  function viewSector(x, y, z) {
    const h = Math.hypot(x, z);
    if (h < Math.abs(y)) return y < 0 ? 30 : 31;
    let ang = -Math.round(Math.atan2(z, -x) * 512 / Math.PI);
    if (ang < 0) ang += 1024;
    return (y > 0 ? 15 : 0) + ((ang * 15) >> 10);
  }
  // the original's 4x4 stipple masks (loops, ramps, grates, glass): flat colour, as see-through as the share of
  // their dots, blended after the solid faces (and writing depth: what is behind them stays behind)
  const seeThrough = pat => pat !== 0xFFFF && pat !== 0;
  // The fence at the map's edge, made to be drawn as netting (hires-material.js, FENCE): its faces' and posts' patterns numbers of
  // its own, and to each length of it a face more, standing where it stands, that the shader lays down as its shadow
  function fence(prims) {
    const F = 65536, up = [];
    for (const p of prims) {
      if (p.lofs) { p.pat = F + 2; continue; }
      if (!p.poly || !seeThrough(p.pat)) continue;
      const foot = Math.min(p.tri[1], p.tri[4], p.tri[7]) < 1; p.pat = foot ? F : F + 1;
      if (foot) up.push(Object.assign({}, p, { pat: F + 3, rank: 4, idx: prims.length + up.length, tri: p.tri.map((v, k) => k % 3 === 1 && v > 1 ? 57 : v) }));
    }
    prims.push(...up);
  }
  function popcount16(v) { let n = 0; for (; v; v &= v - 1) n++; return n; }
  // Decals of one colour that make one marking (a sign's arrow: shaft, bend, head) sometimes leave a
  // unit or two between them in the game's data, closed by its low resolution: a corner that close to
  // another such decal is moved onto it (a little past), so the marking is one piece at any resolution.
  // the area of a triangle list ([v0, v1, v2, ...], each [x, y, z])
  function triArea(t) { let a = 0; for (let k = 0; k + 2 < t.length; k += 3) { const u = t[k + 1].map((x, i) => x - t[k][i]), w = t[k + 2].map((x, i) => x - t[k][i]); a += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2; } return a; }
  // a decal's corners moved out from its middle, frac of the way to where that line leaves its base face (both flat on one
  // plane: the base's triangles tested by barycentric coordinates, the crossing found by halving)
  function growInside(t, base, frac) {
    const uniq = new Map(); for (const v of t) uniq.set(v.join(','), v);
    const vs = [...uniq.values()], c = [0, 1, 2].map(i => vs.reduce((s, v) => s + v[i], 0) / vs.length);
    const inside = p => { for (let k = 0; k + 2 < base.length; k += 3) { const a = base[k], b = base[k + 1], cc = base[k + 2];
      const v0 = cc.map((x, i) => x - a[i]), v1 = b.map((x, i) => x - a[i]), v2 = p.map((x, i) => x - a[i]);
      const d00 = dot(v0, v0), d01 = dot(v0, v1), d02 = dot(v0, v2), d11 = dot(v1, v1), d12 = dot(v1, v2), den = d00 * d11 - d01 * d01;
      if (Math.abs(den) < 1e-9) continue; const u = (d11 * d02 - d01 * d12) / den, w = (d00 * d12 - d01 * d02) / den;
      if (u >= -1e-3 && w >= -1e-3 && u + w <= 1 + 1e-3) return true; } return false; };
    const moved = new Map();
    for (const [key, v] of uniq) {
      const d = v.map((x, i) => x - c[i]), L = Math.hypot(...d); if (L < 1e-6 || !inside(v)) { moved.set(key, v); continue; }
      let lo = 1, hi = 3; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (inside(c.map((x, k) => x + d[k] * m))) lo = m; else hi = m; }
      const s = 1 + (lo - 1) * frac; moved.set(key, c.map((x, k) => x + d[k] * s));
    }
    for (let k = 0; k < t.length; k++) t[k] = moved.get(t[k].join(','));
  }
  // a window's corners onto its panel's own, where one is near (within a third of the window's size): the glass meets the
  // body's lines exactly, as the shell's points are
  function snapCorners(t, base) {
    const bk = new Map(); for (const v of base) bk.set(v.join(','), v); const bs = [...bk.values()];
    let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const v of t) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], v[i]); hi[i] = Math.max(hi[i], v[i]); }
    const tol = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 3, moved = new Map();
    for (const v of t) { const k = v.join(','); if (moved.has(k)) continue; let best = null, bd = tol;
      for (const b of bs) { const d = Math.hypot(b[0] - v[0], b[1] - v[1], b[2] - v[2]); if (d < bd) { bd = d; best = b; } }
      moved.set(k, best ? best.slice() : v); }
    for (let k = 0; k < t.length; k++) t[k] = moved.get(t[k].join(','));
  }
  // how high a base face's own triangles stand over its plane where a decal (t, flat on that plane) lies: each of them cut down to each of
  // the decal's, the highest point of what is left
  function standsOver(t, base, plane) {
    const n = plane.n, less = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    let up = 0;
    for (let i = 0; i + 2 < t.length; i += 3) for (let j = 0; j + 2 < base.length; j += 3) {
      const s = dot(n, cross(less(t[i + 1], t[i]), less(t[i + 2], t[i]))); let q = base.slice(j, j + 3); if (Math.abs(s) < 1e-3) continue;
      for (let e = 0; e < 3 && q.length; e++) {
        const a = t[i + e], m = cross(n, less(t[i + (e + 1) % 3], a)), h = q.map(p => dot(m, less(p, a)) * s), o = [];
        q.forEach((p, k) => { const l = (k + 1) % q.length; if (h[k] > 0) o.push(p); if (h[k] > 0 !== h[l] > 0) { const w = h[k] / (h[k] - h[l]); o.push(p.map((x, c) => x + (q[l][c] - x) * w)); } });
        q = o;
      }
      for (const p of q) up = Math.max(up, dot(n, p) - plane.d);
    }
    return up;
  }
  function closeDecalGaps(prims) {
    const ds = prims.filter(p => p.decal && p.tri.length >= 9);
    if (ds.length < 2) return;
    const near = (px, py, pz, ax, ay, az, bx, by, bz) => {
      const ux = bx - ax, uy = by - ay, uz = bz - az, l2 = ux * ux + uy * uy + uz * uz || 1;
      const t = Math.max(0, Math.min(1, ((px - ax) * ux + (py - ay) * uy + (pz - az) * uz) / l2));
      return [ax + ux * t, ay + uy * t, az + uz * t];
    };
    for (const A of ds) for (const B of ds) {
      if (A === B || A.c[0] !== B.c[0] || A.c[1] !== B.c[1] || A.c[2] !== B.c[2]) continue;
      const ta = A.tri, tb = B.tri, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let k = 0; k < tb.length; k++) { const c = k % 3; if (tb[k] < lo[c]) lo[c] = tb[k]; if (tb[k] > hi[c]) hi[c] = tb[k]; }
      for (let i = 0; i < ta.length; i += 3) {
        if (ta[i] < lo[0] - 3 || ta[i] > hi[0] + 3 || ta[i + 1] < lo[1] - 3 || ta[i + 1] > hi[1] + 3 || ta[i + 2] < lo[2] - 3 || ta[i + 2] > hi[2] + 3) continue;   // (nowhere near it)
        let best = null, bd = 2.6;
        for (let j = 0; j < tb.length; j += 9) for (let e = 0; e < 3; e++) {
          const a = j + e * 3, b = j + ((e + 1) % 3) * 3;
          const q = near(ta[i], ta[i + 1], ta[i + 2], tb[a], tb[a + 1], tb[a + 2], tb[b], tb[b + 1], tb[b + 2]);
          const d = Math.hypot(q[0] - ta[i], q[1] - ta[i + 1], q[2] - ta[i + 2]);
          if (d < bd) { bd = d; best = q; }
        }
        if (best && bd > 0.05) {
          const ox = ta[i], oy = ta[i + 1], oz = ta[i + 2], k = (bd + 0.4) / bd;
          const nx = ox + (best[0] - ox) * k, ny = oy + (best[1] - oy) * k, nz = oz + (best[2] - oz) * k;
          for (let m = 0; m < ta.length; m += 3) if (ta[m] === ox && ta[m + 1] === oy && ta[m + 2] === oz) { ta[m] = nx; ta[m + 1] = ny; ta[m + 2] = nz; }
        }
      }
    }
  }
  // Scale2x (EPX): a pixel picture twice the size, corners filled where two neighbours agree (smooth diagonals,
  // no new colours); values: palette indices, -1 see-through; wraps round horizontally (a panorama)
  function scale2x(src, w, h) {
    const out = new Int16Array(w * h * 4), W2 = w * 2;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const P = src[y * w + x], A = y > 0 ? src[(y - 1) * w + x] : P, D = y < h - 1 ? src[(y + 1) * w + x] : P;
      const C = src[y * w + ((x + w - 1) % w)], B = src[y * w + ((x + 1) % w)];
      const o = y * 2 * W2 + x * 2;
      out[o] = C === A && C !== D && A !== B ? A : P;
      out[o + 1] = A === B && A !== C && B !== D ? B : P;
      out[o + W2] = D === C && D !== B && C !== A ? C : P;
      out[o + W2 + 1] = B === D && B !== A && D !== C ? D : P;
    }
    return out;
  }
  // per-vertex normals of a shape's triangles, averaged over the faces at the same point that bend by less
  // than the crease angle (cosA): rounded bodies, sharp edges where the model has them
  // a car's polygons shaded flat, each with one normal (its triangles' area-weighted sum): no crease across a slightly
  // warped four-sided face; wheels and spheres keep their rounded normals
  // a crashed car's body bent out of shape (shape space, k: 0..1 as it happens): every point moved by an amount
  // fixed by where it is (shared corners move together: no cracks), the side towards the impact pushed in, the
  // roof pressed down
  function crumple(x, y, z, c) {
    // (a smooth field of wrinkles, a few across the car: points close together move nearly alike, so a light or a
    // badge laid on a panel stays on it)
    const k = c.k, e = c.ext, f = 5.5 / e, s0 = c.seed;
    const w = (a, b, o) => Math.sin(a * f + s0 * 1.3 + o) * Math.cos(b * f * 1.7 + s0 * 0.7 - o) + 0.5 * Math.sin((a + b) * f * 2.3 + s0 + o * 2);
    let X = x + w(z, y, 0.3) * e * 0.1, Y = y + w(x, z, 1.9) * e * 0.07, Z = z + w(x, y, 3.7) * e * 0.1;
    const d = (c.dx * x + c.dz * z) / e; if (d > 0.05) { const push = (d - 0.05) * e * 0.8; X -= c.dx * push; Z -= c.dz * push; Y -= push * 0.35; }   // (crushed in where it hit)
    const r = c.top * 0.4; if (y > r) Y -= (y - r) * 0.6;   // (the roof pressed down)
    return [x + (X - x) * k, y + (Y - y) * k, z + (Z - z) * k];
  }
  function flatPanels(prims) {
    for (const p of prims) {
      if (!p.f3 || !p.snrm) continue;
      const t = p.tri; let x = 0, y = 0, z = 0;
      for (let i = 0; i + 8 < t.length; i += 9) {
        const ux = t[i + 3] - t[i], uy = t[i + 4] - t[i + 1], uz = t[i + 5] - t[i + 2], vx = t[i + 6] - t[i], vy = t[i + 7] - t[i + 1], vz = t[i + 8] - t[i + 2];
        x += uy * vz - uz * vy; y += uz * vx - ux * vz; z += ux * vy - uy * vx;
      }
      const l = Math.hypot(x, y, z); if (!l) continue;
      for (let k = 0; k < p.snrm.length; k += 3) { p.snrm[k] = x / l; p.snrm[k + 1] = y / l; p.snrm[k + 2] = z / l; }
    }
  }
  function smoothNormals(prims, cosA) {
    const at = new Map(), key = (t, i) => ((Math.round(t[i] * 8) + 65536) * 131072 + Math.round(t[i + 1] * 8) + 65536) * 131072 + Math.round(t[i + 2] * 8);   // (one number for a place: a car's reach no further than 8192. In words it took most of the time, and a car whose springs are out far is made again at each picture of the game's)
    const faces = [];
    for (const p of prims) {
      const t = p.tri;
      for (let i = 0; i + 8 < t.length; i += 9) {
        const ux = t[i + 3] - t[i], uy = t[i + 4] - t[i + 1], uz = t[i + 5] - t[i + 2], vx = t[i + 6] - t[i], vy = t[i + 7] - t[i + 1], vz = t[i + 8] - t[i + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
        const f = { n: [nx / l, ny / l, nz / l], w: l };
        faces.push(f);
        for (let k = 0; k < 9; k += 3) { const q = key(t, i + k); if (!at.has(q)) at.set(q, []); at.get(q).push(f); }
      }
    }
    let fi = 0;
    for (const p of prims) {
      const t = p.tri, out = p.snrm = new Float32Array(t.length);
      for (let i = 0; i + 8 < t.length; i += 9, fi++) {
        const f = faces[fi];
        for (let k = 0; k < 9; k += 3) {
          let x = 0, y = 0, z = 0;
          for (const g of at.get(key(t, i + k))) { const d = g.n[0] * f.n[0] + g.n[1] * f.n[1] + g.n[2] * f.n[2]; if (d > cosA) { x += g.n[0] * g.w; y += g.n[1] * g.w; z += g.n[2] * g.w; } }
          const l = Math.hypot(x, y, z) || 1;
          out[i + k] = x / l; out[i + k + 1] = y / l; out[i + k + 2] = z / l;
        }
      }
    }
  }
  const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function planeOf(P) {
    const a = P[0];
    for (let i = 1; i < P.length - 1; i++) {
      const u = [P[i][0] - a[0], P[i][1] - a[1], P[i][2] - a[2]], v = [P[i + 1][0] - a[0], P[i + 1][1] - a[1], P[i + 1][2] - a[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n);
      if (l > 1e-3) {
        for (let k = 0; k < 3; k++) n[k] /= l;
        const box = [0, 1, 2].map(k => [Math.min(...P.map(p => p[k])), Math.max(...P.map(p => p[k]))]);
        return { n, d: dot(n, a), box };
      }
    }
    return null;
  }
  const overlap = (A, B) => A && B && A.every((r, k) => r[0] <= B[k][1] + 1 && B[k][0] <= r[1] + 1);
  // lines become two thin crossed strips so they can be painted in order with the polygons
  // a line (cables, wires, antennas, lettering, a car's strokes): a square tube, as wide in the world as suits
  // its shape's size (shape(): a car's strokes fine, a sign's letters bolder, a bridge's cables at most 2.5), so
  // it shrinks with distance like the rest; the vertex shader keeps it from going below about 1.5 screen pixels
  // (0.3 of the original's pixels), so far ones don't vanish (see lofs)
  const LINE_W = 0.6;
  // a polygon's points with each face-vertex that lies on one of its edges (not at an end) added along that edge, in order:
  // a neighbouring face that has the point as a corner then meets this one exactly, instead of along a longer edge
  function weld(P, verts) {
    const out = [];
    for (let k = 0; k < P.length; k++) {
      const a = P[k], b = P[(k + 1) % P.length], ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
      out.push(a);
      if (!l2) continue;
      const on = [];
      for (const v of verts) {
        if (v === a || v === b) continue;
        const t = ((v[0] - a[0]) * ab[0] + (v[1] - a[1]) * ab[1] + (v[2] - a[2]) * ab[2]) / l2;
        if (t <= 0.005 || t >= 0.995) continue;
        const dx = v[0] - a[0] - ab[0] * t, dy = v[1] - a[1] - ab[1] * t, dz = v[2] - a[2] - ab[2] * t;
        if (dx * dx + dy * dy + dz * dz < 0.5) on.push([t, v]);
      }
      on.sort((p, q) => p[0] - q[0]);
      for (const [, v] of on) out.push(v);
    }
    return out;
  }
  function line(tri, a, b, ofs, width = LINE_W) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(d[0], d[1], d[2]), h = width / 2;
    const u = len > 1e-6 ? d.map(v => v / len) : [0, 1, 0];
    const t = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let p = [u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]]; const pl = Math.hypot(...p); p = p.map(v => v / pl * h);
    const q = [u[1] * p[2] - u[2] * p[1], u[2] * p[0] - u[0] * p[2], u[0] * p[1] - u[1] * p[0]];
    if (len < 1e-6) { b = [a[0] + u[0] * h * 2, a[1] + u[1] * h * 2, a[2] + u[2] * h * 2]; }
    const c = (o, s1, s2) => [o[0] + p[0] * s1 + q[0] * s2, o[1] + p[1] * s1 + q[1] * s2, o[2] + p[2] * s1 + q[2] * s2];
    const sides = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
    for (let i = 0; i < 4; i++) {
      const [s1, s2] = sides[i], [r1, r2] = sides[(i + 1) % 4];
      const a0 = c(a, s1, s2), a1 = c(a, r1, r2), b0 = c(b, s1, s2), b1 = c(b, r1, r2);
      tri.push(a0, a1, b1, a0, b1, b0);
      if (ofs) { const o0 = c([0, 0, 0], s1, s2), o1 = c([0, 0, 0], r1, r2); ofs.push(o0, o1, o1, o0, o1, o0); }   // (each corner's offset from the axis: the shader widens by it)
    }
  }
  function sphere(tri, c, r) {
    const N = 8, M = 12, pt = (i, j) => { const t = Math.PI * i / N, f = 2 * Math.PI * j / M; return [c[0] + r * Math.sin(t) * Math.cos(f), c[1] + r * Math.cos(t), c[2] + r * Math.sin(t) * Math.sin(f)]; };
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) tri.push(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j), pt(i + 1, j + 1), pt(i, j + 1));
  }
  // wheels: a tyre (tread and sidewalls) with a silver rim set into each side; us gets per-vertex u
  // around the wheel (tread/sidewall: u, rim: 2 + u) so the shader can turn the pattern
  // (a wheel primitive: disc centres a0 and b0, and on the first disc a point up (p1) and one forward (p2):
  // steering turns the discs, which the forward point shows; the line between the centres is not their
  // axis. The wheel is a true cylinder on the discs' axis, between the two discs.)
  function cylinder(tri, a0, b0, r, us, p1, p2, parts) {   // parts (per vertex): 0 tread, 1 tyre side, 2 hub
    if (p1 && p2) {
      const A = new T.Vector3(...a0), B = new T.Vector3(...b0);
      const up = new T.Vector3(...p1).sub(A), fw = new T.Vector3(...p2).sub(A), n = new T.Vector3().crossVectors(up, fw);
      if (n.lengthSq() > 1e-6) {
        n.normalize(); if (n.x < 0) n.negate();   // every wheel's axis the same way across the car: all roll the same way
        // a steered (front) wheel is built straight (its vertices' angle jitters on small wheels: they are
        // whole numbers); the drawing turns it by the car's smoothed steering (see DynBuf.fill)
        if (parts && parts.front) { parts.phi = Math.atan2(n.z, n.x); const l = Math.hypot(n.x, n.z); n.x = l; n.z = 0; }
        const c = A.clone().add(B).multiplyScalar(0.5), half = Math.max(1, Math.abs(B.clone().sub(A).dot(n)) / 2);
        a0 = c.clone().addScaledVector(n, -half).toArray(); b0 = c.clone().addScaledVector(n, half).toArray();
        if (parts) { parts.centre = c.toArray(); parts.halfW = half; }
      }
    } else if (b0[0] < a0[0]) [a0, b0] = [b0, a0];
    const a = new T.Vector3(...a0), b = new T.Vector3(...b0), axis = b.clone().sub(a), len = axis.length(), ax = axis.clone().normalize();
    const u = Math.abs(ax.y) < 0.9 ? new T.Vector3(0, 1, 0) : new T.Vector3(1, 0, 0);
    const v1 = u.clone().cross(ax).normalize(), v2 = ax.clone().cross(v1).normalize();
    const S = 18, rr = r * 0.66, inset = Math.min(len * 0.18, r * 0.25);
    const ring = (o, i, rad) => { const t = 2 * Math.PI * i / S; return o.clone().addScaledVector(v1, Math.cos(t) * rad).addScaledVector(v2, Math.sin(t) * rad).toArray(); };
    const ai = a.clone().addScaledVector(ax, inset), bi = b.clone().addScaledVector(ax, -inset);
    for (let i = 0; i < S; i++) {
      const u0 = i / S, u1 = (i + 1) / S, um = (u0 + u1) / 2;
      const quad = (p0, p1, q0, q1, w0, w1, part) => { tri.push(p0, q0, q1, p0, q1, p1); if (us) us.push(w0, w0, w1, w0, w1, w1); if (parts) parts.push(part, part, part, part, part, part); };
      quad(ring(a, i, r), ring(a, i + 1, r), ring(b, i, r), ring(b, i + 1, r), u0, u1, 0);        // tread
      for (const [o, oi, sgn] of [[a, ai, 1], [b, bi, -1]]) {
        const s0 = ring(o, i, r), s1 = ring(o, i + 1, r), t0 = ring(o, i, rr), t1 = ring(o, i + 1, rr);
        quad(s0, s1, t0, t1, u0, u1, 1);                                                           // sidewall
        quad(t0, t1, ring(oi, i, rr), ring(oi, i + 1, rr), u0, u1, 1);                            // lip down to the rim
        tri.push(oi.toArray(), ring(oi, sgn > 0 ? i + 1 : i, rr), ring(oi, sgn > 0 ? i : i + 1, rr));   // rim face
        if (us) us.push(2 + um, 2 + (sgn > 0 ? u1 : u0), 2 + (sgn > 0 ? u0 : u1));
        if (parts) parts.push(2, 2, 2);
      }
    }
  }
  // A banked piece's road leans more and more from one end to the other, or turns as it leans, and the game cut it into a dozen flat triangles, each looking
  // its own way: by the hour's light each was a shade of its own. How the road as a whole leans at each corner of its faces (its painted
  // lines too), for the light alone (p.lean, twice as long as a normal: by that the shader knows it): across the road only, so the same all
  // the way over it, and at either end just as the next piece has it. (w: the road's width, h: its outer edge's height)
  function leaning(name, prims) {
    if (!/^(bank|btur|[lr]ban)$/.test(name)) return;
    const w = 240, h = 130, turn = name === 'btur', road = prims.filter(p => p.poly && (p.mat === 19 || p.mat === 21)), at = new Map(); let side = 1;
    if (!turn) for (const { tri: t, added } of road) if (!added) for (let k = 0; k < t.length; k += 3) if (Math.abs(t[k]) > w / 2 - 2) { const y = at.get(t[k + 2]) || 0; at.set(t[k + 2], Math.max(y, t[k + 1])); if (t[k + 1] > h / 2) side = Math.sign(t[k]); }
    const Z = [...at].sort((a, b) => a[0] - b[0]), high = z => { const i = Math.max(1, Z.findIndex(q => q[0] >= z)), [a, p] = Z[i - 1], [b, q] = Z[i]; return z >= Z[Z.length - 1][0] ? Z[Z.length - 1][1] : p + (q - p) * Math.max(0, (z - a) / (b - a)); };
    for (const p of road) {
      const t = p.tri, L = new Float32Array(t.length); let any = false;
      for (let k = 0; k < t.length; k += 3) {
        let x = side, z = 0, y = h; if (turn) { x = t[k] + 1024; z = t[k + 2] + 1024; const l = Math.hypot(x, z); x /= l; z /= l; } else y = high(t[k + 2]);   // (a corner: round its tiles' own)
        any = any || y > 0; const l = 2 / Math.hypot(y, w); L[k] = -x * y * l; L[k + 1] = w * l; L[k + 2] = -z * y * l;
      }
      if (any) p.lean = L;   // (its level start is as any road)
    }
  }
  root.StuntsGeom = { leaning, crumple, flatPanels, smoothNormals, dist, dot, planeOf, overlap, LINE_W, weld, line, sphere, cylinder, facePlane, backShows, cross3, SPHERE, viewSector, seeThrough, fence, popcount16, triArea, growInside, snapCorners, standsOver, closeDecalGaps, scale2x };
})(window);
