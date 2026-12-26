// The HD view's small surprises. "Each race" in the Effects menu (stuntsFx.each): another hour and other weather every race
// (surprise), or a day that passes, an hour on with every race (pass). A shooting star now and then on a clear night. Fireworks
// beyond the finish when you win (stuntsFx.win). LOOKS ONLY: nothing here is read by the game (but how long it lets the race run
// on after a win: extend, below).
// Everything a race may need is made ready while the menus are up, one small piece a picture: a race starts no slower for it
'use strict';
(function (root) {
  const T = root.THREE, LI = root.StuntsLight, W = root.StuntsWeather; if (!T || !LI || !W) return;
  const FX = () => root.stuntsFx, HOURS = Object.keys(LI.HOURS), KINDS = Object.keys(W.WX), KEY = 'stunts-each', rnd = Math.random, ASKED = (/[?&]each=(same|surprise|pass)\b/.exec(root.location ? root.location.search : '') || [])[1], EACH = () => ASKED || FX().each;   // (the address's, whatever is chosen)
  const SU = root.StuntsSurprise = { now: null, next: null, longest: 0, each: EACH };
  // (test: the speed test's (perflog.js), in a race that stands still: the hours and weathers are the menu's then, not Each race's; fire, star:
  // that one shown, standing still where there is most of it)
  SU.test = null;

  // ---- each race its own hour and weather ----
  // now: what this race has, in place of the menu's plain choice (which stays as it was chosen); next: what the coming one gets,
  // chosen as a race is over. The same race started again (R, or Re-Start Driving: the race routine is not left) and its replay keep theirs
  let racing = false, turn = 0, hold = {}, view = null, last = null; try { last = JSON.parse(root.localStorage.getItem(KEY)); } catch (_) {}
  const plain = () => ({ hour: FX().hour, weather: FX().weather }), on = () => !SU.test && (EACH() === 'surprise' || EACH() === 'pass'), other = (a, was) => { const l = a.filter(x => x !== was); return l[Math.floor(rnd() * l.length)]; };
  function pick() {
    const was = SU.now || last, i = HOURS.indexOf(was ? was.hour : '');
    if (EACH() === 'surprise') { const p = was || plain(); return { hour: LI.asked || other(HOURS, p.hour), weather: W.asked || other(KINDS, p.weather) }; }
    // (the day begins at the hour chosen in the menu, if one is)
    return { hour: LI.asked || (LI.HOURS[hold.hour] ? hold.hour : was ? HOURS[(i + 1) % HOURS.length] : LI.HOURS[FX().hour] ? FX().hour : HOURS[0]), weather: W.asked || W.want0(FX()) };
  }
  // (what the menu shows, and a race has)
  W.want0 = W.want; const h0 = LI.want; LI.want = fx => LI.asked || (on() && SU.now ? SU.now.hour : h0(fx)); W.want = fx => W.asked || (on() && SU.now ? SU.now.weather : W.want0(fx));
  // what the view is to be lit by (hires-view.js, setHour): in the menus already what the next race gets, seen nowhere there
  SU.ahead = () => on() && !racing;
  SU.wants = fx => { if (!SU.ahead()) return { hour: LI.want(fx), weather: W.want(fx) }; if (EACH() === 'surprise') W.learn(); return SU.next || (SU.next = pick()); };
  SU.begin = v => { view = v; if (!going) { going = steps(v); requestAnimationFrame(go); } };
  // (worker.js: out of a race; the race routine begins. live: driven, not a replay)
  // (a moment later: the race's last picture may still stand while the menu or the results come up)
  SU.menu = v => { view = v; racing = false; const n = ++turn; if (v.hourCan()) setTimeout(() => { if (n === turn && SU.ahead()) SU.begin(v); }, 1200); };
  SU.race = (v, live) => {
    view = v; racing = true; turn++; going = null; show.at = null; show.won = live ? null : show.won;
    if (on() && v.hourCan()) { if (live || !SU.now) { SU.now = SU.next || pick(); last = SU.now; try { root.localStorage.setItem(KEY, JSON.stringify(last)); } catch (_) {} } v.setHour(); }
    SU.next = null; hold = {};
  };
  // (chosen in the Effects menu, fx.js: an hour or a weather for the race that is on; switched over: this race stays as it is)
  SU.chose = (k, v) => {
    if (!/^(hour|weather|each)$/.test(k)) return;
    SU.next = null; going = null;
    if (k === 'each') { last = null; try { root.localStorage.removeItem(KEY); } catch (_) {} hold = {}; SU.now = v === 'same' ? null : SU.now || (racing ? plain() : null); }
    else if (on()) { if (!racing) hold[k] = v; if (SU.now) SU.now = Object.assign({}, SU.now, { [k]: v }); }
    if (view && SU.ahead()) setTimeout(() => { if (SU.ahead()) SU.begin(view); }, 600);
  };
  // (the Effects menu's word on it)
  SU.note = small => !on() || !SU.now ? '' : racing ? small ? 'Above: this race\'s own.' : 'Above: what this race has. A restart keeps it.' : small ? 'Above: your last race\'s.' : 'Above: what your last race had.';

  // One piece a picture, while the menus are up: the shaders' words, then each shader, then what the weathers and the night are made of
  let going = null, ready = '';
  const go = () => {
    if (!going) return; if (document.hidden) { requestAnimationFrame(go); return; }
    const t = performance.now(); let r; do { const t1 = performance.now(); r = going.next(); SU.longest = Math.max(SU.longest, performance.now() - t1); } while (!r.done && performance.now() - t < 4);
    if (r.done) { going = null; SU.readyAt = performance.now(); } else requestAnimationFrame(go);
  };
  function* steps(v) {
    const p = SU.wants(FX()); yield; if (!LI.P || LI.madeAt !== LI.made) { W.set(p.weather); LI.set(p.hour); } yield;   // (only for the shaders' words: the light itself changes as the race begins)
    const key = [EACH(), EACH() === 'surprise' || p.weather, LI.writes, v.r.shadowMap.enabled].join(); if (key === ready) return;
    const r = v.r, rt = new T.WebGLRenderTarget(1, 1), one = (sc, cam, o, m, own) => { const was = o.material, t = r.getRenderTarget(); o.material = m; sc.traverse = f => f(o); if (own) r.setRenderTarget(rt); try { r.compile(sc, cam); } catch (_) {} finally { delete sc.traverse; o.material = was; if (own) r.setRenderTarget(t); } };
    if (FX().sky3d && root.StuntsClouds && !v.clouds3 && !/[?&]noclouds3d\b/.test(root.location.search)) { v.clouds3 = new root.StuntsClouds(v.scene); v.clouds3.show(false); yield; }
    const all = EACH() === 'surprise' ? KINDS : [p.weather], seen = new Map();
    for (const f of [...LI.parts(v), ...W.parts(v, all), () => { if (!star.mesh) makeStar(v); }]) { f(); yield; }
    // (each material once for what it is on: one thing, or many drawn at once; and its copy for the mirrors)
    for (const [sc, cam, own] of [[v.scene, v.cam], [v.domeScene, v.cam], [v.skyScene, v.skyCam], ...LI.scenes(), ...W.scenes()]) {
      const l = []; sc.traverse(o => { for (const m of [].concat(o.material || [])) for (const q of [m, m.userData.refl]) if (q) { const k = o.isInstancedMesh ? 1 : 2, had = seen.get(q) || 0; if (!(had & k)) { seen.set(q, had | k); l.push([o, q]); } } });
      for (const [o, m] of l) { one(sc, cam, o, m, own); yield; }
    }
    // (the track, which is not there yet: a stand-in for its pieces, their mirrored copies, their shadows, and their depths before the headlights)
    const [mats, dns] = v.trackMats(), g = new T.BufferGeometry(), im = new T.InstancedMesh(g, mats[0], 1), dark = new T.Scene(); dark.fog = v.scene.fog; g.setAttribute('color', new T.Float32BufferAttribute([0, 0, 0], 3));
    for (const m of mats) for (const q of [m, m.userData.refl]) if (q) { one(v.scene, v.cam, im, q); yield; }
    if (r.shadowMap.enabled) { const f = v.scene.fog; v.scene.fog = null; dns.side = [T.BackSide, T.FrontSide, T.DoubleSide][mats[0].side]; one(v.scene, v.cam, im, dns, true); v.scene.fog = f; yield; }   // (as the renderer draws a shadow map: no fog, a face from behind)
    for (const o of [im, v.dyn.mesh]) { one(dark, v.cam, o, LI.heads, true); yield; }
    if (!SU.hills) { const hz = SU.hills = v.horizonMesh(new T.Texture(), 1, 0, [0, 0, 0], 0); v.domeScene.remove(hz); one(v.domeScene, v.cam, hz, hz.material); yield; }   // (and the far mountains, one shader whatever the scenery: kept, or it is let go of)
    rt.dispose(); ready = key;
  }

  // ---- a shooting star ----
  // At night under an open sky, now and then: a thin line that runs a hand's width across the stars and is gone, its tail soft. Drawn
  // with the stars, behind the mountains; between two there is nothing to draw
  const star = { mesh: null, next: 0, at: -1e9 };
  function makeStar(v) {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, 1, 0, 1, -1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const m = star.mesh = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
      uniforms: { a: { value: new T.Vector3(0, 1, 0) }, b: { value: new T.Vector3(0, 1, 0) }, k: { value: 0 }, w: { value: new T.Vector2(0.002, 0.002) } },
      vertexShader: `uniform vec3 a; uniform vec3 b; uniform vec2 w; varying vec2 q;
void main() { q = position.xy; mat4 M = projectionMatrix * modelViewMatrix; vec4 p = M * vec4( a * 1e5, 1.0 ), e = M * vec4( b * 1e5, 1.0 ); if ( p.w < 1.0 || e.w < 1.0 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
  vec2 d = ( p.xy / p.w - e.xy / e.w ) / w; d = d / max( length( d ), 1e-4 ); vec4 c = mix( e, p, position.x ); c.xy += ( vec2( -d.y, d.x ) * position.y + d * ( position.x * 2.0 - 1.0 ) ) * w * c.w; gl_Position = c; }`,
      fragmentShader: 'uniform float k; varying vec2 q; void main() { float s = 1.0 - q.y * q.y, x = q.x; gl_FragColor = vec4( mix( vec3( 0.45, 0.62, 1.0 ), vec3( 1.0, 0.98, 0.92 ), x * x ) * ( k * s * s * ( x * x * 0.55 + 0.75 * pow( x, 14.0 ) ) ), 0.0 ); }' }));
    m.frustumCulled = m.visible = false; m.renderOrder = 0.45; m.userData.part = 'sky, shooting star'; v.domeScene.add(m);
  }
  const ndc = (v, x, y) => new T.Vector3(x, y, 0.5).applyMatrix4(v.cam.projectionMatrixInverse).normalize().transformDirection(v.cam.matrixWorld);
  // (where the picture's upright middle line meets the horizon, 1 its top)
  const horizon = v => { let y = -1; for (let i = 0; i <= 40; i++) if (ndc(v, 0, i / 20 - 1).y <= 0) y = i / 20 - 1; return y; };
  SU.fly = (v, now) => {   // (a way across the sky before you, down a little; false: too little sky in the picture)
    const yh = horizon(v), top = 1 - yh; if (top < 0.35) return false; const s = rnd() < 0.5 ? -1 : 1, x = -s * (0.1 + 0.6 * rnd()), y = yh + top * (0.62 + 0.3 * rnd());
    const a = ndc(v, x, y), len = 0.17 + 0.13 * rnd(), side = new T.Vector3().crossVectors(a, new T.Vector3(0, 1, 0)).normalize(), way = side.multiplyScalar(s).addScaledVector(new T.Vector3(0, 1, 0), -0.25 - 0.45 * rnd()).normalize(); if (a.y < 0.06) return false;
    star.a = a; star.way = way.addScaledVector(a, -way.dot(a)).normalize(); star.len = len; star.time = 520 + 380 * rnd(); star.at = now; return true;
  };
  function stars(v, now) {   // (says whether one is to be drawn)
    if (!(LI.on && LI.name === 'night' && (W.name === 'clear' || W.name === 'cloudy') && v.dome.visible)) { star.next = 0; return false; }
    const f = (now - star.at) / star.time; if (!star.next) star.next = now + 6000 + 16000 * rnd();
    if (now > star.next) star.next = now + (SU.fly(v, now) ? 24000 + 46000 * rnd() : 3000);
    if (!star.mesh) { makeStar(v); return true; }   // (drawn once, black: its shader made now, not as the first one falls)
    star.mesh.material.uniforms.k.value = 0; if (!(f >= 0 && f < 1)) return false; streak(v, f); return true;
  }
  function streak(v, f) {
    const u = star.mesh.material.uniforms, at = x => star.a.clone().multiplyScalar(Math.cos(x)).addScaledVector(star.way, Math.sin(x)), h = star.len * f, tail = Math.min(h, star.len * 0.6 * (1 - 0.6 * Math.max(0, f - 0.6) / 0.4)), z = v.r.getDrawingBufferSize(new T.Vector2()), px = Math.max(1.3, 1.5 * z.y / 900);
    u.a.value.copy(at(h)); u.b.value.copy(at(h - tail - 0.001)); u.w.value.set(2 * px / z.x, 2 * px / z.y); u.k.value = 1.1 * Math.min(1, f / 0.18) * Math.min(1, (1 - f) / 0.35) * (W.name === 'cloudy' ? 0.7 : 1); star.mesh.position.copy(v.dome.position);
  }
  { const s0 = LI.sky; LI.sky = v => { s0(v); if (star.mesh) star.mesh.visible = !!star.on && v.dome.visible; }; }   // (not in the water's mirror picture)

  // ---- fireworks over the finish ----
  // Seven bursts in five seconds: flat kites in the game's own colours, each flying out, slowing and falling, longer the faster, and
  // changing colour in steps, as pictures of 256 colours did it. One draw for all of them, worked out from the time alone
  const N = 7, OUT = 46, INN = 18, PER = OUT + INN + 1, LAST = 4.95, show = { mesh: null, at: null, won: null, armed: true, t: 0 };
  // (when each bursts; how far aside and how high, as parts of the sky in the picture; how large; ring, ball or willow)
  const PLAN = [[0.62, -0.28, 0.6, 1, 0], [1.25, 0.34, 0.64, 0.92, 1], [1.8, 0.02, 0.48, 0.8, 0], [2.4, -0.44, 0.7, 0.95, 2], [2.95, 0.5, 0.56, 0.95, 0], [3.2, -0.14, 0.66, 1, 1], [3.45, 0.16, 0.58, 1.15, 0]];
  // (its two colours, from the outside in: as near these as the game's palette has them)
  const HUES = [[[255, 60, 48], [255, 232, 72]], [[255, 226, 60], [255, 96, 220]], [[96, 236, 96], [255, 255, 255]], [[255, 190, 60], [255, 240, 150]], [[90, 130, 255], [255, 255, 255]], [[255, 90, 216], [96, 236, 255]], [[255, 70, 50], [255, 236, 80]]];
  SU.make = v => {
    if (show.mesh) return; const g = new T.InstancedBufferGeometry(), a = [], b = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < PER; j++) {
      const inn = j >= OUT, n = inn ? INN : OUT, q = inn ? j - OUT : j, kind = PLAN[i][4], r = (q * 0.754877 + i * 0.37) % 1; let y = 1 - 2 * (q + 0.5) / n, h = Math.sqrt(1 - y * y), A = q * 2.399963 + i;
      if (kind === 1 && !inn) { A = q / n * 2 * Math.PI; const c = Math.cos(A), s = Math.sin(A), t = 0.42; a.push(c, s * Math.sin(t) + 0.12 * c, s * Math.cos(t), i); } else a.push(h * Math.cos(A), y, h * Math.sin(A), i);
      b.push(r, j === PER - 1 ? 2 : inn ? 1 : 0);
    }
    g.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, -1, 0.66, 0, 1, 0.66, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 1, 3, 2]); g.setAttribute('a', new T.InstancedBufferAttribute(new Float32Array(a), 4)); g.setAttribute('b', new T.InstancedBufferAttribute(new Float32Array(b), 2)); g.instanceCount = N * PER;
    const vec = (n, f) => Array.from({ length: n }, f);
    const m = show.mesh = new T.Mesh(g, new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { t: { value: -1 }, px: { value: 0.002 }, fB: { value: vec(N, () => new T.Vector4()) }, fR: { value: vec(N, () => new T.Vector4()) }, fC: { value: vec(N * 4, () => new T.Vector3()) } },
      vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 a; attribute vec2 b; uniform float t; uniform float px; uniform vec4 fB[ ${N} ]; uniform vec4 fR[ ${N} ]; uniform vec3 fC[ ${N * 4} ]; flat varying vec3 vC;
// (thrown out at once, held back by the air, then falling)
vec3 way( vec3 d, float R, float G, float s ) { float e = 1.0 - exp( -3.0 * s ); return d * R * e - vec3( 0.0, G * ( s - e / 3.0 ) / 3.0, 0.0 ); }
void main() {
  int i = int( a.w + 0.5 ); vec4 B = fB[ i ], Q = fR[ i ]; float s = t - B.w, R = Q.x, w; vec3 p, e; bool out_ = false;
  if ( b.y > 1.5 ) {   // (the rocket on its way up)
    float u = 1.0 + s / 0.6, f = max( u - 0.22, 0.0 ); out_ = u < 0.0 || u > 1.0; u = u * ( 2.0 - u ); f = f * ( 2.0 - f ); vec3 o = vec3( Q.w * R, 0.0, 0.0 );
    p = mix( vec3( B.x, 0.0, B.z ) + o, B.xyz, u ); e = mix( vec3( B.x, 0.0, B.z ) + o, B.xyz, f ); w = R * 0.022; vC = fC[ i * 4 + 3 ];
  } else {
    bool inn = b.y > 0.5; float life = Q.y * ( 0.86 + 0.28 * b.x ), f = s / life, r = R * ( inn ? 0.5 : 0.94 + 0.12 * b.x ), G = Q.z * R; out_ = s < 0.0 || f > 1.0; s = max( s, 0.0 );
    p = B.xyz + way( a.xyz, r, G, s ); e = B.xyz + way( a.xyz, r, G, max( s - ( Q.z > 1.2 ? 0.34 : 0.15 ), 0.0 ) );
    w = R * ( inn ? 0.03 : 0.036 ) * ( 1.0 - smoothstep( 0.5, 1.0, f ) ) * smoothstep( -0.02, 0.06, s ); vC = s < 0.09 ? fC[ i * 4 + 3 ] : inn ? fC[ i * 4 + 2 ] : f < 0.6 + 0.1 * b.x ? fC[ i * 4 ] : fC[ i * 4 + 1 ];
  }
  vec3 c = cameraPosition - p; if ( w > 0.0 ) w = max( w, length( c ) * px * 0.9 ); vec3 d = p - e; float l = length( d ); d = l > 1e-3 ? d / l : vec3( 0.0, 1.0, 0.0 ); if ( l < 3.0 * w ) e = p - d * 3.0 * w;
  vec3 x = mix( e, p, position.y ) + normalize( cross( d, c ) + vec3( 0.0, 1e-4, 0.0 ) ) * ( position.x * w ); gl_Position = out_ || w <= 0.0 ? vec4( 2.0, 2.0, 2.0, 1.0 ) : projectionMatrix * viewMatrix * vec4( x, 1.0 );
#include <logdepthbuf_vertex>
}`,
      fragmentShader: '#include <common>\n#include <logdepthbuf_pars_fragment>\nflat varying vec3 vC;\nvoid main() {\n#include <logdepthbuf_fragment>\n  gl_FragColor = vec4( vC, 1.0 ); }' }));
    m.frustumCulled = m.visible = false; m.matrixAutoUpdate = false; m.userData.part = 'scene, fireworks'; v.scene.add(m);
    if (v.seq != null) try { v.r.compile(v.scene, v.cam); } catch (_) {}   // (switched on in the menu: its shader now, not at the finish)
  };
  // (set out before the camera as it looks now, far enough off that they stay there as the car runs on; no higher than the picture)
  SU.fire = v => {
    SU.make(v); const u = show.mesh.material.uniforms, P = v.cam.projectionMatrix.elements, yh = Math.max(-0.9, Math.min(0.6, horizon(v))), top = 1 - yh, D = 15000, wide = Math.min(1, 1.5 * P[5] ? 1.5 * P[0] / P[5] * 1 : 1), pal = v.pal;
    const near = c => { let b = 0, bd = 1e9; for (let i = 1; i < 256; i++) { const d = (pal[i * 3] * 255 / 63 - c[0]) ** 2 * 0.6 + (pal[i * 3 + 1] * 255 / 63 - c[1]) ** 2 + (pal[i * 3 + 2] * 255 / 63 - c[2]) ** 2 * 0.5; if (d < bd) { bd = d; b = i; } } return new T.Vector3(pal[b * 3] / 63, pal[b * 3 + 1] / 63, pal[b * 3 + 2] / 63); };
    PLAN.forEach(([t0, x, y, k, kind], i) => {
      const d = ndc(v, x * wide, yh + top * y), h = Math.hypot(d.x, d.z) || 1e-3, R = k * D * Math.min(0.3, 0.3 * top) / P[5], [c, c2] = HUES[i];
      u.fB.value[i].set(v.camPos.x + d.x / h * D, Math.max(1.3 * R, v.camPos.y + d.y / h * D), v.camPos.z + d.z / h * D, t0); u.fR.value[i].set(R, kind === 2 ? 1.6 : 1.4, kind === 2 ? 1.5 : 0.8, i % 2 ? 0.5 : -0.5);
      u.fC.value[i * 4].copy(near(c)); u.fC.value[i * 4 + 1].copy(near(c.map(q => q * 0.8))); u.fC.value[i * 4 + 2].copy(near(c2)); u.fC.value[i * 4 + 3].copy(near([255, 250, 214]));
    });
    show.t = 0; show.was = null; show.at = performance.now();
  };

  // Won: how the game itself reckons it on its results screen. Against an opponent: your time, penalties in it, no longer than theirs, or they
  // never came in (still on the way when your time is up: they come in later). Alone: a new best time, shorter than any in the
  // track's high score file (none yet: your first), of a race driven in one go, as only those go in that file
  const D0 = () => StuntsCode.DSEG << 4, rw = a => { const m = view.mem; return m[a] | m[a + 1] << 8; };
  function best() {
    const S = StuntsCode.SYM, a = D0() + S.gameconfig + 13; let n = '', b = 0xFFFF; for (let i = 0; i < 9 && view.mem[a + i]; i++) n += String.fromCharCode(view.mem[a + i]); n = n.toUpperCase() + '.HIG';
    const f = typeof saved !== 'undefined' && saved[n] || root.stuntsBoot && root.stuntsBoot.files && root.stuntsBoot.files[n]; if (f && f.length >= 364) for (let i = 0; i < 7; i++) { const t = f[i * 52 + 0x32] | f[i * 52 + 0x33] << 8; if (t && t < b) b = t; }
    return b;
  }
  function won(tot) {   // (true, false, or null: not known yet)
    const S = StuntsCode.SYM, st = D0() + S.state, G = StuntsCode.STRUCTS.GAMESTATE.fields, C = StuntsCode.STRUCTS.CARSTATE.fields, how = view.mem[D0() + S.byte_43966];
    if (!view.mem[D0() + S.gameconfig + StuntsCode.STRUCTS.GAMEINFO.fields.game_opponenttype]) return !(how & 6) && tot < best();
    const o = rw(st + G.field_144), hit = view.mem[st + G.opponentstate + C.car_crashBmpFlag]; if (o) return o >= tot;
    return hit === 1 || hit === 2 || rw(st + G.game_frame) + rw(D0() + S.elapsed_time1) >= tot ? true : null;
  }
  // The game leaves the race a second after the finish (after a crash, four): after a win five, by its own count of them
  const extend = fps => { const a = D0() + StuntsCode.SYM.state, G = StuntsCode.STRUCTS.GAMESTATE.fields, n = rw(a + G.game_frames_per_sec), at = rw(a + G.game_frame_in_sec), to = Math.min(255, Math.ceil((LAST + 0.15) * fps)); if (at < n && n < to && n < 256) view.mem[a + G.game_frames_per_sec] = to; };
  function fires(v, now) {
    const m = show.mesh, S = StuntsCode.SYM, G = StuntsCode.STRUCTS.GAMESTATE.fields, st = D0() + S.state; if (!FX().win || v.ogHide) { show.at = null; if (m) m.visible = false; return; }
    const tot = rw(st + G.game_total_finish), mode = v.mem[D0() + S.game_replay_mode], fps = S.framespersec != null && rw(D0() + S.framespersec) || 20;
    if (!tot) { show.armed = true; show.at = null; }   // (not in yet; or wound back)
    else if (show.armed) {
      if (mode === 0) { const y = won(tot); if (y != null) show.armed = false; if (y) { show.won = tot; SU.fire(v); extend(fps); } }
      else { show.armed = false; if (mode === 2 && show.won === tot && rw(st + G.game_frame) - rw(st + G.game_pEndFrame) < 1.5 * fps) SU.fire(v); }   // (that race's replay, played over the line: not wound to somewhere after it)
    }
    if (show.at == null) { if (m) m.visible = false; return; }
    if (!root.stuntsPaused) show.t += Math.min(100, Math.max(0, now - (show.was || now))) / 1000; show.was = now;
    if (show.t > LAST) { show.at = null; m.visible = false; return; }
    burst(v, show.t);
  }
  const burst = (v, t) => { const m = show.mesh, u = m.material.uniforms; m.visible = true; u.t.value = t; u.px.value = 2 / (v.cam.projectionMatrix.elements[5] * Math.max(200, v.r.getContext().drawingBufferHeight)); };
  // (as the speed test wants it: see test, above)
  function posed(v, now) {
    const q = SU.test; if (show.mesh) show.mesh.visible = false; if (q.fire) { if (!q.fired) { q.fired = true; const w = [show.at, show.t, show.was]; SU.fire(v); [show.at, show.t, show.was] = w; } burst(v, 3); }
    star.on = !!q.star && !!LI.P && v.dome.visible; if (star.on && !star.mesh) makeStar(v); if (star.on) { const w = star.at; if (q.flown || (q.flown = SU.fly(v, now))) streak(v, 0.5); else star.on = false; star.at = w; }
  }
  SU.show = show; SU.star = star; SU.won = won;

  // each picture (hires-view.js)
  SU.frame = (v, now, race) => {
    view = v; if (!race && show.mesh) show.mesh.visible = false; if (race && SU.test) posed(v, now); else { if (race) fires(v, now); star.on = !!race && !!LI.P && stars(v, now); }
    if (star.mesh) star.mesh.visible = star.on;
  };
})(typeof window !== 'undefined' ? window : globalThis);
