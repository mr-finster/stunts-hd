// Clouds with depth for the HD view's races. The game's clouds are flat pictures at a heading, as far off as anything can be: they
// turn with the view but never come nearer. Here they are solid, at places of their own in the world: near ones slide past the far
// ones as you drive, and each shows another side as you turn round it. Still the game's look: many-sided, flat, white with a grey
// foot, and nothing between. A field of them that goes with the camera without end, drifting a little on the wind: one left behind
// comes up again ahead, out of the haze. It is always of its whole size, so it grows only as fast as you come nearer
'use strict';
(function (root) {
  const T = root.THREE;
  const SPAN = 104000, FAR_ = 47000, HAZE = 40000, COUNT = 54, KINDS = 4;   // (the field's width, where a cloud begins and ends, from where on the sky's colour hides it, how many, how many shapes)
  function rng(s) { return () => (s = (s * 16807) % 2147483647) / 2147483647; }
  // one shape, about 1 wide each way from its middle and flat below: puffs run together, the larger ones in the middle
  function shape(seed) {
    const r = rng(seed), out = [], col = [], nor = [], n = 5 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const u = n > 1 ? i / (n - 1) * 2 - 1 : 0, big = 1 - Math.abs(u) * 0.55, R = (0.3 + 0.16 * r()) * big, cx = u * 0.72 + (r() - 0.5) * 0.12, cz = (r() - 0.5) * 0.42, cy = R * (0.35 + 0.35 * r());
      const g = new T.IcosahedronGeometry(1, 1), p = g.attributes.position, seen = new Map();
      for (let k = 0; k < p.count; k++) {
        const key = [p.getX(k), p.getY(k), p.getZ(k)].map(x => x.toFixed(3)).join(); let j = seen.get(key); if (j == null) seen.set(key, j = 0.86 + 0.28 * r());
        p.setXYZ(k, cx + p.getX(k) * R * 1.25 * j, Math.max(0, cy + p.getY(k) * R * 0.85 * j), cz + p.getZ(k) * R * j);
      }
      for (let k = 0; k < p.count; k += 3) {
        const v = [0, 1, 2].map(q => new T.Vector3().fromBufferAttribute(p, k + q)), nn = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0]));
        if (nn.lengthSq() < 1e-12) continue; nn.normalize();
        // (three flat tones: the top and sides white, the sides away from the sun a shade off it, and the foot grey)
        const tone = nn.y < -0.25 ? 2 : nn.y < 0.35 && nn.x * -0.36 + nn.z * 0.4 < -0.12 ? 1 : 0;
        for (const q of v) { out.push(q.x, q.y, q.z); col.push(tone); nor.push(nn.x, nn.y, nn.z); }
      }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(out, 3)); g.setAttribute('tone', new T.Float32BufferAttribute(col, 1)); g.setAttribute('fnn', new T.Float32BufferAttribute(nor, 3)); return g;
  }
  class Clouds {
    constructor(scene, O = {}) {   // (O: count, seed: a second layer, hires-weather.js)
      const r = rng(O.seed || 1990); this.list = [];
      // (blended, for the last of the haze, but drawn among the solid things: behind a cloud is nothing but the sky. The water's mirror
      // picture keeps in its alpha how much of it is there)
      const DOME = root.StuntsLight.dome, mat = this.mat = new T.ShaderMaterial({
        side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.OneFactor, blendDstAlpha: T.OneMinusSrcAlphaFactor,
        uniforms: { haze: { value: new T.Color() }, foot: { value: new T.Color(0.5, 0.52, 0.56) }, edge: { value: new T.Vector4(HAZE, FAR_ - 1500, FAR_ - 2000, FAR_) }, ...DOME.U, ...root.StuntsLight.U } });
      // (the more of the sky's colour is over a cloud, the further back it is drawn along the same line of sight, so of the same size in the
      // same place: one gone into the sky would else cut a piece out of a nearer one that reaches behind its front. In the water's mirror
      // picture, by the hour, it goes see-through instead: the water works its sky out for itself, darker or lighter than the one above)
      // (written by the hour, or as the original's light has them: hires-light.js)
      root.StuntsLight.use(LIT => { mat.needsUpdate = true;
        mat.vertexShader = '#include <common>\n#include <logdepthbuf_pars_vertex>\nattribute float tone; uniform vec4 edge; flat varying float vT; flat varying vec2 vE; varying float vD; varying vec3 vW;' + (LIT ? 'attribute vec3 fnn; flat varying vec3 vC;' + LIT.SKY + (LIT.CLOUDU || '') : '') + '\nvoid main() { vec4 w = instanceMatrix * vec4( position, 1.0 );' + (LIT ? LIT.CLOUD : ' vW = w.xyz;') + ' vT = tone; float e = distance( instanceMatrix[ 3 ].xz, cameraPosition.xz ); vE = vec2( smoothstep( edge.x, edge.y, e ), 1.0 - smoothstep( edge.z, edge.w, e ) ); float back = vE.x;' + (LIT ? ' if ( liOn > 0.5 && cameraPosition.y < 0.5 ) vE = vec2( 0.0, 1.0 - back );' : '') + ' vD = distance( w.xyz, cameraPosition ); w.xyz += ( w.xyz - cameraPosition ) * back; gl_Position = projectionMatrix * viewMatrix * w;\n#include <logdepthbuf_vertex>\n}';
        mat.fragmentShader = '#include <common>\n#include <logdepthbuf_pars_fragment>\nuniform vec3 haze; uniform vec3 foot; flat varying float vT; flat varying vec2 vE; varying float vD; varying vec3 vW;' + DOME.AT + (LIT ? 'flat varying vec3 vC;' + LIT.SKY : '') + '\nvoid main() {\n#include <logdepthbuf_fragment>\n  vec3 d = normalize( vW - cameraPosition ); float far = 0.55 * smoothstep( 9000.0, 46000.0, vD );   // (paler far off, as the land is; then, a whole cloud at a time, the very colour of the sky behind it; and last of all the stars come through)\n' + (LIT ? '  if ( liOn > 0.5 ) { vec3 s = skyAt( d ); gl_FragColor = vec4( liTone( mix( mix( vC, s, far ), s, vE.x ) ), vE.y );\n  #include <encodings_fragment>\n  return; }\n' : '') + '  vec3 c = vT > 1.5 ? foot : vT > 0.5 ? vec3( 0.84, 0.86, 0.9 ) : vec3( 1.0 );\n  gl_FragColor = vec4( mix( mix( c, haze, far ), domeAt( d ), vE.x ), vE.y );\n  #include <encodings_fragment>\n}'; }, mat);
      const per = Math.ceil((O.count || COUNT) / KINDS);
      this.meshes = Array.from({ length: KINDS }, (_, k) => { const m = new T.InstancedMesh(shape(77 + k * 31), mat, per); m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.frustumCulled = false; scene.add(m); return m; });
      // (spread by cells, one in each, so no crowd and no empty quarter; the higher the larger)
      const side = Math.ceil(Math.sqrt(per * KINDS));
      for (let i = 0; i < per * KINDS; i++) { const h = r(); this.list.push({ x: ((i % side) + 0.15 + 0.7 * r()) / side * SPAN, z: ((Math.floor(i / side)) + 0.15 + 0.7 * r()) / side * SPAN, y: 4500 + h * 5200, s: 1400 + h * 1400 + r() * 1100, w: 0.75 + r() * 0.5, turn: r() * 6.283 }); }
    }
    show(on) { for (const m of this.meshes) m.visible = on; }
    // (eye: the camera. Only what it, or its image in the water, can see is drawn: not those behind you, nor those past the field's edge)
    update(cam, t, horizon, eye) {
      this.mat.uniforms.haze.value.copy(horizon);
      const M = this.m || (this.m = new T.Matrix4()), F = this.f || (this.f = new T.Frustum()), B = this.b || (this.b = new T.Sphere()), n = this.meshes.map(() => 0), wrap = (v, c) => { const d = v - c; return c + d - Math.floor(d / SPAN + 0.5) * SPAN; };
      F.setFromProjectionMatrix(M.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse));
      this.list.forEach((c, i) => {
        const x = wrap(c.x + t * 55, cam.x), z = wrap(c.z + t * 18, cam.z), d = Math.hypot(x - cam.x, z - cam.z);
        const s = d < FAR_ ? c.s : 0, a = c.turn, C = Math.cos(a) * s, S = Math.sin(a) * s;
        if (!s) return; B.center.set(x, c.y + 0.4 * s * c.w, z); B.radius = 1.6 * s + 0.02 * d; if (!F.intersectsSphere(B)) { B.center.y = 1 - B.center.y; if (!F.intersectsSphere(B)) return; }   // (a shape and some room, more far off for the two eyes of the 3D glasses; 1 - y: in the water, at 0.5)
        M.set(C, 0, S, x, 0, s * c.w, 0, c.y, -S, 0, C, z, 0, 0, 0, 1); this.meshes[i % KINDS].setMatrixAt(n[i % KINDS]++, M);
      });
      this.meshes.forEach((m, k) => { m.count = n[k]; m.instanceMatrix.needsUpdate = true; });
    }
  }
  root.StuntsClouds = Clouds;
})(window);
