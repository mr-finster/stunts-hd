// One frame's captured shapes for the HD view (hires-view.js), transformed on the CPU into a single buffer.
// Made by StuntsDynBuf(env): env carries what it shares with the view.
'use strict';
(function (root) {
  const T = root.THREE, { seeThrough, crumple, smoothNormals, flatPanels } = root.StuntsGeom;
  let atCamera, lin, NOSEC, RANKS, SMOOTH_ANGLE;
  // one frame's captured shapes, transformed on the CPU into a single buffer
  class DynBuf {
    constructor(mat, N = 200000) {
      this.pos = new Float32Array(N * 3); this.col = new Float32Array(N * 3); this.nrm = new Float32Array(N * 3); this.spin = new Float32Array(N); this.rank = new Float32Array(N); this.pat = new Float32Array(N); this.lofs = new Float32Array(N * 3); this.one = new Float32Array(N); this.f0 = new Float32Array(N * 3); this.fn = new Float32Array(N * 3); this.N = N;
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
      let v = 0, nSolid = 0;
      const po = this.posOnly, P = this.pos, Cc = this.col, split = Array.isArray(this.mesh.material) && !this.solid;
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
            order.push({ o, sh, M, p, i, d: dx * dx + dy * dy + dz * dz });
          });
        }
        order.sort((a, b) => b.d - a.d);
      }
      const runs = order ? order.map(e => [e.o, e.M, [[e.p, e.i]]]) : objs.map(o => { const sh = o.sh || view.shape(o.ptr, o.paint); return [o, ease(o), sh.prims.map((p, i) => [p, i])]; });
      for (const [o, M, list] of runs) {
        list.forEach(([p, i]) => {
          if (p.pat === 0 || !p.tri.length) return;
          if (pass >= 0 && seeThrough(p.pat) !== (pass === 1)) return;
          if (this.noSee && (p.canopy || seeThrough(p.pat) && !(this.noSee === 'upright' && (p.ribbon || p.plane && p.plane.n[1] > 0.85)))) return;   // (as the static pieces' shadows: nocast in shapeGeo)
          // (a face the original left out because it was at its camera: left out too, if it is really there,
          // within a few units of ours, as when the camera dips into a slope; the rest, e.g. the posts and
          // walls beside the camera the original dropped at its near plane or outside its 4:3 view, are drawn)
          if (onlyDrawn && o.inside && !p.level && !(o.mask[i >> 5] & (1 << (i & 31))) && (!o.camL || atCamera(p, o.camL))) return;
          const t = p.tri, c = p.lc || (p.lc = lin(p.c)), wc = p.wheelC && (p.wlc || (p.wlc = p.wheelC.map(lin)));
          if (v + t.length / 3 > this.N) return;
          const turn = p.wheel ? (o.roll || 0) / (2 * Math.PI * p.wheelR) : 0;
          // a front wheel turned about its centre by the car's steering (shape space)
          const st = p.front ? view.steerOf(o, p) : 0, sc = Math.cos(st), ss = Math.sin(st), wc0 = p.wheelCtr;
          // (a crashed car's wheel moves whole, as the body does at its centre: still round, still on the car)
          let wsh = null; const wy = p.wheel && o.wy && p.wheelAt != null ? o.wy[p.wheelAt] : 0;   // (each wheel on its own spring, on the road: see onRoad)
          if (o.crumple && p.wheel && wc0) { const q = crumple(wc0[0], wc0[1], -wc0[2], o.crumple); wsh = [q[0] - wc0[0], q[1] - wc0[1], q[2] + wc0[2]]; }
          for (let k = 0; k < t.length; k += 3, v++) {
            if (p.wheel) { const w = p.wheel[k / 3], rim = w >= 2 ? 2 : 0; this.spin[v] = 1 + rim + ((w - rim + turn) % 1 + 1) % 1; } else this.spin[v] = p.across ? p.across[k / 3] : p.slope ? -1 : p.lamp || (p.glass ? 0.25 : 0);   // 0: not a wheel; 1..2 tyre, 3..4 rim; -1 a hill's face (shaded by the sun)
            let x = t[k], y = t[k + 1], z = -t[k + 2];
            if (o.crumple && !p.wheel) [x, y, z] = crumple(x, y, z, o.crumple);
            if (st) { const dx = t[k] - wc0[0], dz = t[k + 2] - wc0[2]; x = wc0[0] + dx * sc - dz * ss; z = -(wc0[2] + dx * ss + dz * sc); }
            if (wsh) { x += wsh[0]; y += wsh[1]; z += wsh[2]; }
            y += wy;
            const j = v * 3;
            P[j] = M[0] * x + M[1] * y + M[2] * z + M[3];
            P[j + 1] = M[4] * x + M[5] * y + M[6] * z + M[7];
            P[j + 2] = M[8] * x + M[9] * y + M[10] * z + M[11];
            if (po) continue;   // (a shadow's caster: its places alone, see posOnly)
            const cc = wc ? wc[p.wheelPart[k / 3]] : c;
            this.one[v] = this.solid || (!NOSEC && (o.varA & p.cull2)) ? 0 : p.one;
            if (!(p.f3 && this.one[v])) this.fn[j] = this.fn[j + 1] = this.fn[j + 2] = 0; else { const [a, n] = p.f3; this.f0[j] = M[0] * a[0] + M[1] * a[1] + M[2] * a[2] + M[3]; this.f0[j + 1] = M[4] * a[0] + M[5] * a[1] + M[6] * a[2] + M[7]; this.f0[j + 2] = M[8] * a[0] + M[9] * a[1] + M[10] * a[2] + M[11]; this.fn[j] = M[0] * n[0] + M[1] * n[1] + M[2] * n[2]; this.fn[j + 1] = M[4] * n[0] + M[5] * n[1] + M[6] * n[2]; this.fn[j + 2] = M[8] * n[0] + M[9] * n[1] + M[10] * n[2]; }
            if (p.lofs) { const ox = p.lofs[k], oy = p.lofs[k + 1], oz = -p.lofs[k + 2]; this.lofs[j] = M[0] * ox + M[1] * oy + M[2] * oz; this.lofs[j + 1] = M[4] * ox + M[5] * oy + M[6] * oz; this.lofs[j + 2] = M[8] * ox + M[9] * oy + M[10] * oz; } else { this.lofs[j] = this.lofs[j + 1] = this.lofs[j + 2] = 0; }
            Cc[j] = cc[0]; Cc[j + 1] = cc[1]; Cc[j + 2] = cc[2]; this.rank[v] = (p.rank + (o.layer || 0)) * RANKS + (p.added ? p.idx : i); this.pat[v] = this.solid ? 65535 : p.pat; this.smat[v] = p.mat;
          }
        });
      }
      }
      if (split) { this.geo.clearGroups(); if (nSolid) this.geo.addGroup(0, nSolid, 0); if (v > nSolid) { this.geo.addGroup(nSolid, v - nSolid, 2); this.geo.addGroup(nSolid, v - nSolid, 1); } }   // (only what there is: an empty part was a draw all the same, with all its settings)
      // face normals (three.js's shadow lookup offsets along them; shading itself uses flat derivatives),
      // or, for cars, normals smoothed across gentle bends (see smoothNormals)
      const Nn = this.nrm;
      if (this.smooth) {
        let w = 0;
        for (const o of objs) {
          const sh = view.shape(o.ptr, o.paint), M = ease(o);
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
            for (let k = 0; k < n.length; k += 3, w++) {
              const x = -n[k], y = -n[k + 1], z = n[k + 2], j = w * 3;   // mirrored space: -S n (the winding flips)
              Nn[j] = M[0] * x + M[1] * y + M[2] * z; Nn[j + 1] = M[4] * x + M[5] * y + M[6] * z; Nn[j + 2] = M[8] * x + M[9] * y + M[10] * z;
            }
          });
        }
        this.upload(v, split ? null : view.seq + ':' + objs.map(o => o.ptr + '/' + o.paint).join(','));
        return;
      }
      if (!po) for (let i = 0; i + 2 < v; i += 3) {
        const a = i * 3, b = a + 3, c = a + 6;
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l; ny /= l; nz /= l;
        for (let k = 0; k < 9; k += 3) { Nn[a + k] = nx; Nn[a + k + 1] = ny; Nn[a + k + 2] = nz; }
      }
      this.upload(v, split ? null : view.seq + ':' + objs.map(o => o.ptr + '/' + o.paint).join(','));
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
