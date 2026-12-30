// One frame's captured shapes for the HD view (hires-view.js), transformed on the CPU into a single buffer.
// Made by StuntsDynBuf(env): env carries what it shares with the view.
'use strict';
(function (root) {
  const T = root.THREE, { seeThrough, crumple, smoothNormals, flatPanels } = root.StuntsGeom;
  let atCamera, lin, NOSEC, RANKS, SMOOTH_ANGLE;
  // The loops over a face's points, some 6000 a car and picture, each by itself and given nothing but plain rows of numbers: in one with all that is
  // asked about a face, the browser threw its quick version away and began again with the slow one at every new kind of face that came by,
  // several milliseconds a picture for a quarter of a second.   at: where the piece stands (rows of a 3x4)
  const at = new Float64Array(12); let room = new Float64Array(3000);   // (room: see bent)
  // points t, as the game has them, into P from its j-th number on (up: raised by so much)
  function places(t, P, j, up) {
    const a = at[0], b = at[1], c = at[2], d = at[3], e = at[4], f = at[5], g = at[6], h = at[7], i = at[8], k = at[9], l = at[10], m = at[11];
    for (let q = 0; q < t.length; q += 3, j += 3) {
      const x = t[q], y = t[q + 1] + up, z = -t[q + 2];
      P[j] = a * x + b * y + c * z + d; P[j + 1] = e * x + f * y + g * z + h; P[j + 2] = i * x + k * y + l * z + m;
    }
  }
  // directions t, turned only
  function ways(t, P, j) {
    const a = at[0], b = at[1], c = at[2], e = at[4], f = at[5], g = at[6], i = at[8], k = at[9], l = at[10];
    for (let q = 0; q < t.length; q += 3, j += 3) { const x = t[q], y = t[q + 1], z = -t[q + 2]; P[j] = a * x + b * y + c * z; P[j + 1] = e * x + f * y + g * z; P[j + 2] = i * x + k * y + l * z; }
  }
  // (normals: the other way round, as the winding flips in mirrored space)
  function facing(t, P, j) {
    const a = at[0], b = at[1], c = at[2], e = at[4], f = at[5], g = at[6], i = at[8], k = at[9], l = at[10];
    for (let q = 0; q < t.length; q += 3, j += 3) { const x = -t[q], y = -t[q + 1], z = t[q + 2]; P[j] = a * x + b * y + c * z; P[j + 1] = e * x + f * y + g * z; P[j + 2] = i * x + k * y + l * z; }
  }
  // a face's plane (a point of it and its normal, F) for each of its points
  function planes(F, f0, fn, j, end) {
    const a = at[0], b = at[1], c = at[2], d = at[3], e = at[4], f = at[5], g = at[6], h = at[7], i = at[8], k = at[9], l = at[10], m = at[11];
    const x = a * F[0] + b * F[1] + c * F[2] + d, y = e * F[0] + f * F[1] + g * F[2] + h, z = i * F[0] + k * F[1] + l * F[2] + m, nx = a * F[3] + b * F[4] + c * F[5], ny = e * F[3] + f * F[4] + g * F[5], nz = i * F[3] + k * F[4] + l * F[5];
    for (; j < end; j += 3) { f0[j] = x; f0[j + 1] = y; f0[j + 2] = z; fn[j] = nx; fn[j + 1] = ny; fn[j + 2] = nz; }
  }
  // one colour for all its points; or a wheel's three, by the part each point is on
  function colour(c, C, j, end) { const r = c[0], g = c[1], b = c[2]; for (; j < end; j += 3) { C[j] = r; C[j + 1] = g; C[j + 2] = b; } }
  function colours(c, part, C, j) { for (let q = 0; q < part.length; q++, j += 3) { const k = part[q] * 3; C[j] = c[k]; C[j + 1] = c[k + 1]; C[j + 2] = c[k + 2]; } }
  // how far round a wheel each of its points is, turned by so much: 1..2 on the tyre, 3..4 on the rim (x - trunc(x): x % 1 to the bit, and much quicker)
  function spins(w, turn, S, v) { for (let q = 0; q < w.length; q++, v++) { const rim = w[q] >= 2 ? 2 : 0; let x = w[q] - rim + turn; x -= Math.trunc(x); x++; S[v] = 1 + rim + (x - Math.trunc(x)); } }
  // one frame's captured shapes, transformed on the CPU into a single buffer
  class DynBuf {
    constructor(mat, N = 200000) {
      this.pos = new Float32Array(N * 3); this.col = new Float32Array(N * 3); this.nrm = new Float32Array(N * 3); this.spin = new Float32Array(N); this.rank = new Float32Array(N); this.pat = new Float32Array(N); this.lofs = new Float32Array(N * 3); this.f0 = new Float32Array(N * 3); this.fn = new Float32Array(N * 3); this.N = N; this.leans = [];
      const g = this.geo = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage));
      g.setAttribute('color', new T.BufferAttribute(this.col, 3).setUsage(T.DynamicDrawUsage));
      g.setAttribute('normal', new T.BufferAttribute(this.nrm, 3).setUsage(T.DynamicDrawUsage));
      g.setAttribute('rank', new T.BufferAttribute(this.rank, 1).setUsage(T.DynamicDrawUsage));
      g.setAttribute('pat', new T.BufferAttribute(this.pat, 1).setUsage(T.DynamicDrawUsage));
      this.smat = new Uint8Array(N); g.setAttribute('smat', new T.BufferAttribute(this.smat, 1));   // (each face's game material, for matUnder; not drawn)
      g.setAttribute('spin', new T.BufferAttribute(this.spin, 1).setUsage(T.DynamicDrawUsage));
      g.setAttribute('lofs', new T.BufferAttribute(this.lofs, 3).setUsage(T.DynamicDrawUsage));
      g.setAttribute('f0', new T.BufferAttribute(this.f0, 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('fn', new T.BufferAttribute(this.fn, 3).setUsage(T.DynamicDrawUsage));
      this.mesh = new T.Mesh(g, mat); this.mesh.frustumCulled = false;
    }
    fill(view, objs, ease, onlyDrawn) {
      let v = 0, nSolid = 0, nDeck = -1; this.leans.length = 0;
      const po = this.posOnly, P = this.pos, split = Array.isArray(this.mesh.material) && !this.solid;
      // (split: solid faces first, then the stippled ones, drawn see-through by the second material)
      for (const pass of split ? [0, 1] : [-1]) {
      if (pass === 1) nSolid = v;
      // (the see-through faces farthest first, as they blend: one seen through another, both show)
      let order = null;
      if (pass === 1 && view.camPos) {
        const cp = view.camPos; order = [];
        for (const o of objs) {
          const sh = o.sh || view.shape(o.ptr, o.paint), M = ease(o);
          sh.prims.forEach((p, i) => {
            if (!seeThrough(p.pat) || !p.tri.length) return;
            if (!p.cen) { const t = p.tri, c = [0, 0, 0]; for (let k = 0; k < t.length; k += 3) { c[0] += t[k]; c[1] += t[k + 1]; c[2] -= t[k + 2]; } p.cen = c.map(x => x / (t.length / 3)); }
            const [x, y, z] = p.cen, dx = M[0] * x + M[1] * y + M[2] * z + M[3] - cp.x, dy = M[4] * x + M[5] * y + M[6] * z + M[7] - cp.y, dz = M[8] * x + M[9] * y + M[10] * z + M[11] - cp.z;
            order.push({ o, sh, M, p, i, d: dx * dx + dy * dy + dz * dz, far: p.deck ? (M[3] - cp.x) ** 2 + (M[7] - cp.y) ** 2 + (M[11] - cp.z) ** 2 : 0 });
          });
        }
        order.sort((a, b) => (a.p.deck ? 1 : 0) - (b.p.deck ? 1 : 0) || (a.p.deck ? b.far - a.far || a.i - b.i : b.d - a.d));   // (see-through roads after all else, piece by piece, each one's lines on its road: a part of their own that hides nothing, below)
      }
      if (order) { nDeck = 1e9; for (const e of order) { if (e.p.deck && nDeck > v) nDeck = v; at.set(e.M); v = this.face(view, e.o, e.p, e.i, v, pass, onlyDrawn); } nDeck = Math.min(nDeck, v); }
      else for (const o of objs) { const L = (o.sh || view.shape(o.ptr, o.paint)).prims; at.set(ease(o)); for (let i = 0; i < L.length; i++) v = this.face(view, o, L[i], i, v, pass, onlyDrawn); }
      }
      this.decks = nDeck > -1 && nDeck < v;
      if (split) { this.geo.clearGroups(); if (nSolid) this.geo.addGroup(0, nSolid, 0); if (v > nSolid) { if (nDeck < 0) nDeck = v; if (nDeck > nSolid) this.geo.addGroup(nSolid, nDeck - nSolid, 2); this.geo.addGroup(nSolid, v - nSolid, 1); } }   // (only what there is: an empty part was a draw all the same, with all its settings)
      // face normals (three.js's shadow lookup offsets along them; shading itself uses flat derivatives),
      // or, for cars, normals smoothed across gentle bends (see smoothNormals)
      const Nn = this.nrm;
      if (this.smooth) {
        let w = 0;
        for (const o of objs) {
          const sh = view.shape(o.ptr, o.paint); at.set(ease(o));
          if (!sh.smoothed) { smoothNormals(sh.prims, Math.cos(SMOOTH_ANGLE * Math.PI / 180)); flatPanels(sh.prims); sh.smoothed = true; }
          sh.prims.forEach((p, i) => {
            if (p.pat === 0 || !p.tri.length) return;
            if (o.inside && !p.level && !(o.mask[i >> 5] & (1 << (i & 31)))) return;
            if (w + p.tri.length / 3 > this.N) return;
            const n = p.snrm;
            if (o.crumple && !p.wheel) {   // (crumpled: each face lit by its new shape)
              for (let k = 0; k < n.length; k += 9, w += 3) {
                const j = w * 3, ax = P[j + 3] - P[j], ay = P[j + 4] - P[j + 1], az = P[j + 5] - P[j + 2], bx = P[j + 6] - P[j], by = P[j + 7] - P[j + 1], bz = P[j + 8] - P[j + 2];
                let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
                for (let q = 0; q < 9; q += 3) { Nn[j + q] = nx; Nn[j + q + 1] = ny; Nn[j + q + 2] = nz; }
              }
              return;
            }
            facing(n, Nn, w * 3); w += n.length / 3;
          });
        }
        this.upload(v, split ? null : view.seq + ':' + objs.map(o => o.ptr + '/' + o.paint).join(','));
        return;
      }
      if (!po) for (let i = 0, q = 0; i + 2 < v; i += 3) {
        if (i === this.leans[q]) { i = this.leans[q + 1] - 3; q += 2; continue; }
        const a = i * 3, b = a + 3, c = a + 6;
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l; ny /= l; nz /= l;
        for (let k = 0; k < 9; k += 3) { Nn[a + k] = nx; Nn[a + k + 1] = ny; Nn[a + k + 2] = nz; }
      }
      this.upload(v, split ? null : view.seq + ':' + objs.map(o => o.ptr + '/' + o.paint).join(','));
    }
    // one face (p, the i-th of its shape) of the piece o: its points put in from the v-th on; back comes the next one's place
    face(view, o, p, i, v, pass, onlyDrawn) {
      const t = p.tri, n = t.length / 3; if (p.pat === 0 || !n) return v;
      if (pass >= 0 && seeThrough(p.pat) !== (pass === 1)) return v;
      if (this.noSee && (p.canopy || seeThrough(p.pat) && !(this.noSee === 'upright' && (p.ribbon || p.plane && p.plane.n[1] > 0.85)))) return v;   // (as the static pieces' shadows: nocast in shapeGeo)
      // (a face the original left out because it was at its camera: left out too, if it is really there,
      // within a few units of ours, as when the camera dips into a slope; the rest, e.g. the posts and
      // walls beside the camera the original dropped at its near plane or outside its 4:3 view, are drawn)
      if (onlyDrawn && o.inside && !p.level && !(o.mask[i >> 5] & (1 << (i & 31))) && (!o.camL || atCamera(p, o.camL))) return v;
      if (v + n > this.N) return v;
      const end = v + n, j = v * 3, wy = p.wheel && o.wy && p.wheelAt != null ? o.wy[p.wheelAt] : 0;   // (each wheel on its own spring, on the road: see onRoad)
      places(o.crumple || p.front ? this.bent(view, o, p) : t, this.pos, j, wy);
      if (this.posOnly) return end;   // (a shadow's caster: its places alone, see below)
      if (p.wheel) spins(p.wheel, (o.roll || 0) / (2 * Math.PI * p.wheelR), this.spin, v); else if (p.across) this.spin.set(p.across, v); else this.spin.fill(p.slope ? -1 : p.lamp || (p.glass ? 0.25 : 0), v, end);   // (0: not a wheel; -1: a hill's face (shaded by the sun); across: how far across a road's painted line)
      // (a car's faces are drawn from both sides, all but its chassis' undersides: see under)
      if (p.f3 && p.one && (!this.solid || p.under) && (NOSEC || !(o.varA & p.cull2))) planes(p.f6 || (p.f6 = Float64Array.of(...p.f3[0], ...p.f3[1])), this.f0, this.fn, j, end * 3); else this.fn.fill(0, j, end * 3);   // (nought: drawn from both sides)
      if (p.lean) { ways(p.lean, this.nrm, j); this.leans.push(v, end); }   // (a banked road's: its own already, from here to there)
      if (p.lofs) ways(p.lofs, this.lofs, j); else this.lofs.fill(0, j, end * 3);
      if (p.wheelC) colours(p.wlc || (p.wlc = Float64Array.from(p.wheelC.flatMap(lin))), p.wheelPart, this.col, j); else colour(p.lc || (p.lc = Float64Array.from(lin(p.c))), this.col, j, end * 3);
      this.rank.fill((p.rank + (o.layer || 0)) * RANKS + (p.added ? p.idx : i), v, end); this.pat.fill(this.solid ? 65535 : p.pat, v, end); this.smat.fill(p.mat, v, end);
      return end;
    }
    // a face's points out of their usual places (shape space): a crashed car's, a steered wheel's; good till the next face's
    bent(view, o, p) {
      const t = p.tri; if (room.length < t.length) room = new Float64Array(t.length);
      const out = room.subarray(0, t.length), st = p.front ? view.steerOf(o, p) : 0, sc = Math.cos(st), ss = Math.sin(st), wc0 = p.wheelCtr;
      // (a crashed car's wheel moves whole, as the body does at its centre: still round, still on the car)
      let wsh = null; if (o.crumple && p.wheel && wc0) { const q = crumple(wc0[0], wc0[1], -wc0[2], o.crumple); wsh = [q[0] - wc0[0], q[1] - wc0[1], q[2] + wc0[2]]; }
      for (let k = 0; k < t.length; k += 3) {
        let x = t[k], y = t[k + 1], z = -t[k + 2];
        if (o.crumple && !p.wheel) [x, y, z] = crumple(x, y, z, o.crumple);
        if (st) { const dx = t[k] - wc0[0], dz = t[k + 2] - wc0[2]; x = wc0[0] + dx * sc - dz * ss; z = -(wc0[2] + dx * ss + dz * sc); }   // (a front wheel turned about its centre by the car's steering)
        if (wsh) { x += wsh[0]; y += wsh[1]; z += wsh[2]; }
        out[k] = x; out[k + 1] = y; out[k + 2] = -z;
      }
      return out;
    }
    // (posOnly: a buffer only ever drawn into shadow maps (dynShadow, dynCarSh): the depth pass reads its places alone, so its
    // colours, normals and the rest are neither worked out nor sent, a car's 3000 vertices' worth a frame)
    // only the v vertices in use go to the GPU (the buffers hold 200,000: sent whole, some 17 MB a buffer, every frame)
    // (colour, rank and pattern change only with the game's picture and its objects' order: sent again only for a new one, another
    // order or another count (the same picture's cars in another order, and the opponent's colour flashed on yours); the
    // see-through faces, sorted by the camera, always; issue 37)
    upload(v, seq) {
      const g = this.geo; g.setDrawRange(0, v);
      const same = seq != null && seq === this.upSeq && v === this.upV; this.upSeq = seq; this.upV = v;
      for (const k of this.posOnly ? ['position'] : same ? ['position', 'normal', 'spin', 'lofs', 'f0', 'fn'] : ['position', 'color', 'normal', 'rank', 'pat', 'spin', 'lofs', 'f0', 'fn']) {
        const a = g.attributes[k]; a.updateRange.offset = 0; a.updateRange.count = Math.max(1, v) * a.itemSize; a.needsUpdate = true;
      }
    }
  }
  root.StuntsDynBuf = env => { ({ atCamera, lin, NOSEC, RANKS, SMOOTH_ANGLE } = env); return DynBuf; };
})(window);
