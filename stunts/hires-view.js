// Page side of the high-resolution view. Each game frame the worker reports which polygons the original
// renderer decided to draw (shape + primitive), in the order it would paint them, plus each shape's
// camera-space transform and the projection constants. Here they are painted in that same order, with
// no depth buffer, exactly like the original, only at display resolution and with motion interpolated
// between game frames.
'use strict';
(function (root) {
  const T = root.THREE, H = root.StuntsHires;
  const VCOUNT = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 2, 6, 3];   // primidxcounttab   // vertices per primitive type (11 sphere, 12 wheel)
  const MAXV = 300000;
  // the HD effects one by one (the Effects menu, fx.js; kept as JSON in localStorage 'stunts-fx'); the address's switches
  // still win: ?noshadow, ?norefl off whatever is kept, ?grass, ?full on (issue 41)
  const Q = root.location ? root.location.search : '';
  // (stuntsFxDef: each as the game comes, the one place for it. each: hires-surprise.js. refl: the water's reflections, road: the roads'; one switch
  // had both: kept from then, road is what refl was chosen as)
  const FX = root.stuntsFx = Object.assign({}, root.stuntsFxDef = { shadows: true, refl: true, road: true, boom: true, crumple: true, grass: false, aa: true, full: false, auto: true, fast: true, dust: true, waves: true, sky3d: true, detail: true, hour: 'original', weather: 'clear', each: 'same', card: true, mt32: false, rumble: true, low: 0 },
    (() => { try { const s = JSON.parse(root.localStorage.getItem('stunts-fx')) || {}; return 'refl' in s ? Object.assign({ road: s.refl }, s) : s; } catch (_) { return {}; } })());
  // (effects lowered by themselves on a computer that can't keep up, FX.low: 1 no reflections or grass, 2 no shadows
  // either; counted up by the page while pictures still come late at the lowest resolution (main.js, resTick), kept with
  // the other switches, back to none when one is changed in the Effects menu; FX.auto off: never. ?lite: from 1. Issue 18)
  const fxLow = root.stuntsFxLow = () => FX.full ? 0 : Math.max(/[?&]lite\b/.test(Q) ? 1 : 0, FX.auto !== false ? FX.low | 0 : 0);

  // Shaders made ahead, the page not standing still for them. The browser makes them on threads of its own, many at once, as long as nobody
  // asks for one; three.js asks for each as soon as it has handed it over (0.2 s each on a Mac, one after the other). So hand(f): what f
  // compiles goes to the chip, and three.js is stopped there (an error thrown, which f catches: it has kept nothing yet). When it comes
  // with the same words again it gets the one made meanwhile, under the one it holds (own). take(f): the same, but only what is
  // made already, nothing new. done: all handed over are made
  function early(gl) {
    const made = new Map(), was = {}, par = gl.getExtension('KHR_parallel_shader_compile'); let on = 0, at = 0, sync = null;
    for (const k of ['shaderSource', 'compileShader', 'attachShader', 'linkProgram', 'bindAttribLocation', 'deleteProgram']) was[k] = gl[k].bind(gl);
    for (const k of ['useProgram', 'getProgramParameter', 'getProgramInfoLog', 'getActiveUniform', 'getUniformLocation', 'getActiveAttrib', 'getAttribLocation']) { const f = gl[k]; gl[k] = (p, a) => f.call(gl, p && p.own || p, a); }
    gl.shaderSource = (s, t) => { s.words = t; }; gl.compileShader = () => {}; gl.attachShader = (p, s) => { (p.parts || (p.parts = [])).push(s); };
    gl.bindAttribLocation = (p, i, n) => { p.first = i + n; was.bindAttribLocation(p, i, n); };
    gl.deleteProgram = p => { if (p && p.own) was.deleteProgram(p.own); was.deleteProgram(p); };
    gl.linkProgram = p => {
      const l = p.parts, k = l.map(s => s.words).join('\n') + (p.first || ''), had = made.get(k); p.parts = null;
      if (had && on !== 1) { made.delete(k); p.own = had; return; }
      if (had || on === 2) was.deleteProgram(p); else { for (const s of l) { was.shaderSource(s, s.words); was.compileShader(s); was.attachShader(p, s); } was.linkProgram(p); if (on) { made.set(k, p); at = performance.now(); } }
      if (on) { for (const s of l) gl.deleteShader(s); throw 0; }
    };
    const by = (n, f) => { on = n; try { f(); } finally { on = 0; } };
    return { hand(f) { by(1, f); gl.flush(); }, take(f) { by(2, f); },
      mark() { sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); }, idle() { if (sync && gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED) { gl.deleteSync(sync); sync = null; } return !sync; },   // (the chip through with all up to the mark)
      done() { if (!par) return performance.now() - at > 1500; for (const p of made.values()) if (!gl.getProgramParameter(p, par.COMPLETION_STATUS_KHR)) return false; return true; },   // (a browser that can't say: a while later)
      left() { let n = 0; if (par) for (const p of made.values()) if (!gl.getProgramParameter(p, par.COMPLETION_STATUS_KHR)) n++; return [n, made.size]; },   // (how many are still being made, of how many)
      lost() { made.clear(); sync = null; gl.getExtension('KHR_parallel_shader_compile'); } };
  }

  class HiresView {
    constructor(canvas, mem, pal, scene, D, S, opts = {}) {
      this.mem = mem; this.pal = pal; this.I = new Int32Array(scene); this.D = D; this.S = S;
      // (issue 10: where another version has the fields of the game's records: hires-capture.js, StuntsOff)
      this.O = typeof StuntsOff === 'function' && typeof StuntsCode !== 'undefined' ? StuntsOff(StuntsCode) : { gs: o => o, cs: o => o, car: 0xD0 };
      this.modern = !!opts.world;
      this.r = new T.WebGLRenderer({ canvas, antialias: FX.aa, alpha: true, logarithmicDepthBuffer: this.modern && !ZSLICE });
      // (three.js's own order, but that a mesh may be given another's place in it: seeId, below)
      this.r.setTransparentSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || b.z - a.z || (a.object.seeId || a.id) - (b.object.seeId || b.id));
      if (this.modern) { if (ZSLICE) this.zWrap(this.r); this.initModern(opts); return; }
      this.r.setClearColor(0x000000, 0);
      this.scene = new T.Scene();
      this.cam = new T.Camera();
      this.cache = new Map();
      this.pos = new Float32Array(MAXV * 3); this.col = new Float32Array(MAXV * 3);
      this.geo = new T.BufferGeometry();
      this.geo.setAttribute('position', new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage));
      this.geo.setAttribute('color', new T.BufferAttribute(this.col, 3).setUsage(T.DynamicDrawUsage));
      const mat = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, depthTest: false, depthWrite: false });
      this.mesh = new T.Mesh(this.geo, mat);
      this.mesh.frustumCulled = false;
      this.scene.add(this.mesh);
      this.seq = -1; this.lastFrame = 0;
    }
    // ---------------------------------------------------------------------------------------------
    // Modern view: a depth buffer instead of the painter's order, lighting with sun shadows, fog, and
    // the whole track at any distance. Near the camera the shapes the original placed this frame are
    // drawn (animated vertices and paint jobs stay right); everywhere else the same shapes, placed by
    // the worker's whole-track walk, come from the static track meshes.
    initModern(opts) {
      const r = this.r; this.phone = !!opts.phone || !!opts.lite; this.lite = !!opts.lite;   // (lite: an older graphics chip, as a phone and lighter still, issue 37)
      this.early = early(r.getContext());
      r.setClearColor(0x000000, 0);
      r.outputEncoding = T.sRGBEncoding;
      r.clippingPlanes = [CLIP];
      // (a far face seen edge-on, the land at the horizon: a pixel it only partly covers takes its depth at the pixel's middle,
      // past the face's edge, where the distance worked back from the corners runs to nothing or below, and the logarithm of
      // that is whatever the graphics chip makes of it: on some, in front of everything, and the far land's colour stood as
      // short dashes on a near wall, at the horizon's height (issue 37). What isn't a distance is drawn as far as can be: past
      // such an edge is past the face's own horizon. ?centroid: the distance taken inside the face as well (it moves the
      // decals' edges by a shade, so not as a rule))
      { const C = T.ShaderChunk;
        C.logdepthbuf_fragment = C.logdepthbuf_fragment.replace('log2( vFragDepth ) * logDepthBufFC * 0.5', '( vFragDepth >= 1.0 ? log2( vFragDepth ) * logDepthBufFC * 0.5 : 1.0 )');
        if (r.capabilities.isWebGL2 && /[?&]centroid\b/.test(Q)) for (const k of ['logdepthbuf_pars_fragment', 'logdepthbuf_pars_vertex']) C[k] = C[k].replace(/(centroid )?varying float vFragDepth;/, 'centroid varying float vFragDepth;'); }
      r.shadowMap.enabled = FX.shadows && fxLow() < 2 && !/[?&]noshadow\b/.test(Q); r.shadowMap.type = T.PCFSoftShadowMap;   // (?noshadow, ?flat: to measure what the picture costs, issue 37)   // (filtered, then re-sharpened in getShadow: straight hard edges, no stair steps, no blur)
      this.shadowHw(!/[?&]shpack\b/.test(Q));   // (the shadow maps as depth textures the graphics chip compares itself, one lookup a map; ?shpack: colour pictures of packed depths, four lookups a map, as before)
      // (the original look's own shader, hires-material.js leanShader; not with what only the old one draws: the realistic look, the
      // baked light, the old depth and shadow maps)
      LEAN = OG && ZSLICE > 0 && SH_HW && !/[?&](fullshader|light|carsh)\b/.test(Q);
      if (LEAN) { r.clippingPlanes = []; r.render(new T.Scene(), new T.Camera()); }   // (its reflections' materials cut themselves at the water. An empty picture: the renderer counts its planes anew only as it draws, and made a dozen shaders twice)
      if (!/[?&]shevery\b/.test(Q)) this.shadowSkip();   // (?shevery: every map drawn every picture, as before)
      this.W = new Int32Array(opts.world); this.bgU8 = new Uint8Array(opts.bg); this.worldVer = -1;
      this.cache = new Map(); this.geoCache = new Map();
      this.scene = new T.Scene();
      if (/[?&]flat\b/.test(root.location.search)) this.scene.overrideMaterial = new T.MeshBasicMaterial({ vertexColors: true });
      this.cam = new T.Camera(); this.cam.matrixAutoUpdate = false; this.cam.far = FAR; this.cam.near = NEAR;
      this.scene.fog = new T.Fog(0xffffff, 9000, 90000);
      this.hemi = new T.HemisphereLight(0xdfeeff, 0x6a6048, 0.4); this.scene.add(this.hemi);
      const sun = this.sun = new T.DirectionalLight(0xfff2dc, 0.68);   // level ground: about its original colour; walls darker
      sun.castShadow = true; sun.shadow.mapSize.setScalar(2048);   // (was 8192, a phone's 4096: as large again as the picture several times over, drawn often; the near map keeps close shadows crisp, issue 37)   // (texels of under half a unit round the camera: crisp edges; a phone's half that, the near map keeps close ones crisp)
      sun.shadow.camera.layers.enable(3);   // (the track's shadows cast by its pieces' low-detail shapes, on layer 3 only: see buildWorld)
      sun.shadow.bias = -0.00012; sun.shadow.normalBias = NB;   // (small: shadows touch what casts them)
      const sc = sun.shadow.camera; sc.left = -2600; sc.right = 2600; sc.top = 2600; sc.bottom = -2600; sc.near = 10; sc.far = 16000;
      this.scene.add(sun, sun.target);
      // (no tone mapping: the original palette colours stay as they are)
      // sky environment for reflections: a gradient dome, prefiltered for rough and glossy surfaces
      const env = new T.Scene(), dome = new T.SphereGeometry(100, 32, 16), dc = [];
      const top = new T.Color(0.24, 0.5, 0.88).convertSRGBToLinear(), hor = new T.Color(0.78, 0.88, 0.97).convertSRGBToLinear(), gnd = new T.Color(0.09, 0.12, 0.06);
      for (let i = 0; i < dome.attributes.position.count; i++) { const y = dome.attributes.position.getY(i) / 100, c = y > 0 ? hor.clone().lerp(top, 1 - Math.exp(-y * 4.5)) : hor.clone().lerp(gnd, Math.min(1, -y * 4)); dc.push(c.r, c.g, c.b); }
      dome.setAttribute('color', new T.Float32BufferAttribute(dc, 3));
      env.add(new T.Mesh(dome, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide })));
      const sunDisc = new T.Mesh(new T.SphereGeometry(6, 16, 8), new T.MeshBasicMaterial({ color: new T.Color(12, 11, 9) }));
      sunDisc.position.set(-45, 78, 43); env.add(sunDisc);
      let envMap = null; if (!LEAN) { const pm = new T.PMREMGenerator(r); envMap = pm.fromScene(env, 0.02).texture; pm.dispose(); }   // (the original look's own shader reflects nothing: not made)
      this.mat = modernMaterial({ envMap, envMapIntensity: 0.05, roughness: 0.95 }, 0.16, 0.08);
      // the original's stippled (see-through) faces: flat colour, as see-through as the share of their dots,
      // blended after everything solid (no dot or dither pattern)
      this.matT = modernMaterial({ envMap, envMapIntensity: 0.05, roughness: 0.95, transparent: true, depthWrite: true }, 0.16, 0.08);
      // (and first, the same faces into depth only: then only the nearest layer of them is coloured, so a loop or a
      // ramp's deck reads the same from every angle; blended in turn, two layers or one, as their order flipped with
      // the camera, it switched between dark and see-through while driving towards it)
      this.matTD = modernMaterial({ envMap, envMapIntensity: 0.05, roughness: 0.95, transparent: true, colorWrite: false, depthWrite: true }, 0.16, 0.08);
      this.matPair = [this.mat, this.matT, this.matTD];
      this.matT.depthWrite = false; if (this.matT.userData.refl) this.matT.userData.refl.depthWrite = false;
      // car paint: glossy, reflecting the sky and catching the sun
      this.carMat = modernMaterial({ flatShading: false, envMap, envMapIntensity: 0.6, roughness: 0.42, metalness: 0.08, clearcoat: 0.9, clearcoatRoughness: 0.07 }, 0, 0, true);
      this.bgMat = modernMaterial({ depthTest: false, depthWrite: false, fog: false });
      // (the moving pieces' own copies: one material on both a track piece (drawn many at once) and these had the renderer look its
      // program up again at every change from the one to the other, several times a frame)
      this.matPairD = LEAN ? [0, 1, 2].map(i => { const o = { roughness: 0.95 }; if (i) { o.transparent = true; o.depthWrite = i === 2; } if (i === 2) o.colorWrite = false; return modernMaterial(o, 0.16, 0.08); }) : this.matPair;
      this.dyn = new DynBuf(this.matPairD); this.dyn.mesh.castShadow = this.dyn.mesh.receiveShadow = true;
      this.carShadow = ((root.location && /[?&]carsh=(\w+)/.exec(root.location.search)) || [])[1] || (OG ? 'crisp' : 'map');   // the cars' shadows in a race: 'crisp' (their own maps, see carSunsAt) or 'map' (the sun's, as the scenery's; ?realistic shades by the lights' own shadows)
      this.bgDyn = new DynBuf(this.bgMat); this.bgDyn.mesh.renderOrder = -10;
      // clouds: soft, slightly see-through, lit mostly by the sky
      // (depth-tested at their real distance: transparent objects are drawn after all opaque ones)
      this.cloudMat = modernMaterial({ depthWrite: false, fog: false, transparent: !OG, opacity: OG ? 1 : 0.72, emissive: 0x9aa4b0, roughness: 1 });
      this.cloudDyn = new DynBuf(this.cloudMat); this.cloudDyn.mesh.renderOrder = -9;
      this.scene.add(this.cloudDyn.mesh);
      this.dynFlat = new DynBuf(this.matPairD); this.dynFlat.mesh.receiveShadow = true;
      this.dynCar = new DynBuf(this.carMat); this.dynCar.mesh.receiveShadow = true; this.dynCar.solid = true; this.dynCar.smooth = true;   // (stipple reads as glass on a car)
      this.scene.add(this.dynCar.mesh);
      // what the original drew is shown (its facing tests hide the inside of buildings the camera is in);
      // whole shapes cast the shadows
      this.dyn.mesh.castShadow = false;
      this.dynShadow = new DynBuf(new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: T.DoubleSide })); this.dynShadow.mesh.castShadow = true; this.dynShadow.noSee = 'upright'; this.dynShadow.posOnly = true;
      // (drawn into the shadow maps only: in the views it wrote nothing, but every vertex of it was worked all the same. Its count
      // zeroed for a view's draw (onBeforeRender, which three.js calls for the views, not for a shadow map's), put back after; issue 37)
      { const m = this.dynShadow.mesh; m.onBeforeRender = (r, sc, c, g) => { g.userData.keepN = g.drawRange.count; g.drawRange.count = 0; }; m.onAfterRender = (r, sc, c, g) => { g.drawRange.count = g.userData.keepN; }; }   // (see-through faces standing up cast no shadow: a fence's or grate's shadow is its solid frame; lying flat facing up, a bridge's deck, they do)
      this.scene.add(this.dyn.mesh, this.bgDyn.mesh, this.dynFlat.mesh, this.dynShadow.mesh);
      // the cars' shadows in a race, crisp: each car its own small shadow map from the sun, many times finer than the sun's
      // (whose texels, over its reach, rounded a car's shadow and stepped its edges as it moved); the cars cast only into
      // these (drawn into them on their own, see carSunsAt), and the cars' own lights add no light
      if (this.carShadow === 'crisp') {
        this.dynCarSh = new DynBuf(new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: T.DoubleSide }), 20000); this.dynCarSh.mesh.castShadow = true; this.dynCarSh.noSee = true; this.dynCarSh.posOnly = true; this.dynCarSh.mesh.layers.set(5);
        { const a = this.dynShadow.mesh, m = this.dynCarSh.mesh; m.onBeforeRender = a.onBeforeRender; m.onAfterRender = a.onAfterRender; }   // (nor this one into the view: it opened the screen's own picture once more, before all else, to write nothing)
        this.scene.add(this.dynCarSh.mesh);
        this.carSuns = [0, 1].map(i => {
          const l = new T.DirectionalLight(0xffffff, 0); l.castShadow = true; l.shadow.mapSize.set(CAR_SH_N, CAR_SH_N); l.shadow.autoUpdate = false; l.shadow.radius = 3 + i; l.layers.enable(5);
          const c = l.shadow.camera; c.left = c.bottom = -CAR_SH_R; c.right = c.top = CAR_SH_R; c.updateProjectionMatrix();
          this.scene.add(l, l.target); return l;
        });
        this.carShCam = new T.Camera(); this.carShCam.layers.set(5);
        // (the scene as that camera sees it, the two lights and the cars alone: three.js keeps a scene's lights by the scene, and these two in place of
        // all five, then all five again, had it look every material's shader up anew, in every picture)
        this.carShScene = Object.create(this.scene, { children: { value: [...this.carSuns, this.dynCarSh.mesh] }, autoUpdate: { value: false } });
        // the near map: the scenery's shadows close to the camera as crisp as the cars', from a light of its own (no light
        // of its own either), the sun's map handing over further off (nearSunAt)
        const l = this.nearSun = new T.DirectionalLight(0xffffff, 0); l.castShadow = true; l.shadow.mapSize.set(NEAR_SH_N, NEAR_SH_N); l.shadow.autoUpdate = false; l.shadow.radius = 2;   // (radius: the map's tag in getShadow)
        const c = l.shadow.camera; c.left = c.bottom = -NEAR_SH_R; c.right = c.top = NEAR_SH_R; c.updateProjectionMatrix();
        this.scene.add(l, l.target);
      }
      // the ground beyond the track and between hills (flat land is not a shape in the original)
      // (in rings, each about 1.6 times as wide as the one inside it: as one fan of 128 long thin triangles from the camera out to
      // the horizon, the position along each was worked out too roughly near the camera, and grass a few car lengths off took
      // the distance's full haze, a teal patch in the cockpit view, issue 37)
      const g = (() => { const S = 128, rs = [0]; for (let r = 2 / FAR; r < 0.5; r *= 1.6) rs.push(r); rs.push(0.5);
        const pos = [0, 0, 0], idx = [];
        for (let i = 1; i < rs.length; i++) for (let k = 0; k < S; k++) { const a = k / S * 2 * Math.PI; pos.push(rs[i] * Math.cos(a), rs[i] * Math.sin(a), 0); }
        const at = (i, k) => i === 0 ? 0 : 1 + (i - 1) * S + (k % S);
        for (let k = 0; k < S; k++) idx.push(0, at(1, k), at(1, k + 1));
        for (let i = 1; i < rs.length - 1; i++) for (let k = 0; k < S; k++) idx.push(at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k), at(i + 1, k + 1), at(i, k + 1));
        const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
        geo.setAttribute('normal', new T.Float32BufferAttribute(new Float32Array(pos.length).map((_, j) => j % 3 === 2 ? 1 : 0), 3)); geo.setIndex(idx);
        return geo.rotateX(-Math.PI / 2); })(), n = g.attributes.position.count;   // (a disc: it ends where the horizon stands, all round)
      g.setAttribute('rank', new T.BufferAttribute(new Float32Array(n).fill(-60 * RANKS), 1));   // (behind everything on it: see RANKS)
      g.setAttribute('pat', new T.BufferAttribute(new Float32Array(n).fill(65535), 1));
      this.groundMat = modernMaterial({ vertexColors: false }, 0.14, 0.1);
      g.setAttribute('color', new T.BufferAttribute(new Float32Array(n * 3).fill(1), 3));   // white: "the ground" for the grass map
      this.ground = new T.Mesh(g, this.groundMat); this.ground.receiveShadow = true; this.ground.frustumCulled = false;
      this.ground.scale.set(FAR, 1, FAR); this.scene.add(this.ground);
      // (it is flat: a ray that doesn't come through its height within its reach can't meet it, and its thousands of triangles needn't be
      // asked one by one. camClear sends four rays a picture, a third of the page's own work in the car)
      this.ground.raycast = function (r, out) {
        const y = this.matrixWorld.elements[13], a = r.ray.origin.y, e = a + r.ray.direction.y * r.far;
        if (Math.min(a, e) > y + 0.001 || Math.max(a, e) < y - 0.001) return;
        T.Mesh.prototype.raycast.call(this, r, out);
      };
      // car select: the stage is a picture, so a shadow-only disc at the car's wheels catches its shadow
      this.stage = new T.Mesh(new T.CircleGeometry(1, 48).rotateX(-Math.PI / 2), new T.ShadowMaterial({ opacity: 0.42, side: T.DoubleSide }));
      // (the shadow as in a race: the same shade all over, its edges made hard as getShadow's; fading out only at the disc's rim)
      this.stage.material.onBeforeCompile = sh => {
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vDisc;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDisc = position.xz;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vDisc;')
          .replace('#include <shadowmap_pars_fragment>', () => shHw(T.ShaderChunk.shadowmap_pars_fragment.replace(
            'float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowBias, float shadowRadius, vec4 shadowCoord ) {',
            s => s.replace('getShadow', 'getShadowRaw').replace(' {', ';') + `
float beside( sampler2D shadowMap, vec3 c, vec2 d ) { return min( texture2DCompare( shadowMap, c.xy + d, c.z ), min( texture2DCompare( shadowMap, c.xy + 2.0 * d, c.z ), texture2DCompare( shadowMap, c.xy + 3.0 * d, c.z ) ) ); }
float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
  float s = smoothstep( 0.42, 0.58, getShadowRaw( shadowMap, shadowMapSize, shadowBias, shadowRadius, shadowCoord ) ); if ( s <= 0.0 ) return s;
  // (light through hairline gaps, where a body's faces don't quite meet, drew thin bright lines through the shadow: what has it close by on both sides, along any of four ways, is dark too)
  vec3 c = shadowCoord.xyz / shadowCoord.w; c.z += shadowBias; float r = max( 0.0012, 1.1 / shadowMapSize.x );
  for ( int i = 0; i < 4; i ++ ) { float a = 0.3 + 0.7854 * float( i ), q; vec2 d = r * vec2( cos( a ), sin( a ) ); q = beside( shadowMap, c, d ); if ( q < 1.0 ) s = min( s, max( q, beside( shadowMap, c, -d ) ) ); }
  return s; }
` + s.replace('getShadow', 'getShadowRaw'))))
          .replace('gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );', `gl_FragColor = vec4( color, ${OG_SHADOW.toFixed(3)} * ( 1.0 - smoothstep( 0.95, 1.0, length( vDisc ) ) ) * ( 1.0 - getShadowMask() ) );`);
      };
      this.stage.material.customProgramCacheKey = () => 'stage' + SH_HW;
      this.stage.receiveShadow = true; this.stage.frustumCulled = false; this.stage.matrixAutoUpdate = false;
      this.scene.add(this.stage);
      this.statics = new T.Group(); this.scene.add(this.statics); this.statics.updateMatrixWorld = () => {};   // (its blocks stand where they are, their copies' places in the world as they are: nothing to work out, several hundred times a picture)
      this.hidden = [];
      // the original sky picture, drawn here (not by the page) so it can follow the eased camera every frame
      // and be cut just above its own horizon, where this view's ground takes over
      this.skyData = new Uint8Array(320 * 200 * 4);
      this.skyTex = new T.DataTexture(this.skyData, 320, 200, T.RGBAFormat);
      this.skyTex.magFilter = T.LinearFilter; this.skyTex.minFilter = T.LinearFilter;   // (sRGB values, shown as they are)
      this.skyScene = new T.Scene(); this.skyCam = new T.OrthographicCamera(-1, 1, 1, -1, -1, 1);
      // (the outline of hills and buildings against the sky: the filtered mask, sharpened into a smooth edge
      // instead of the picture's pixel steps)
      this.skyQuad = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ extensions: { derivatives: true },
        transparent: true, depthTest: false, depthWrite: false, uniforms: { map: { value: this.skyTex }, haze: { value: new T.Color() } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform sampler2D map; uniform vec3 haze; varying vec2 vUv; void main() { vec4 t = texture2D(map, vUv); float w = fwidth(t.a) * 0.7 + 0.02; gl_FragColor = vec4(mix(t.rgb, haze, 0.32), smoothstep(0.5 - w, 0.5 + w, t.a)); }',   // (distant: in the haze)
      }));
      this.skyScene.add(this.skyQuad);
      // the horizon as the original draws it: the scenery's sprites side by side (1024 columns a turn), one
      // sprite pixel per game pixel, crisp, scrolled to where the game has them and on across a wider view
      // (o: panorama column at game x 0; bottom: game row under the sprites; k: canvas width / 4:3 frame)
      this.stripMat = new T.ShaderMaterial({
        transparent: true, depthTest: false, depthWrite: false,
        uniforms: { map: { value: null }, o: { value: 0 }, bottom: { value: 0 }, NH: { value: 1 }, k: { value: 1 }, below: { value: new T.Vector4(0, 0, 0, 0) }, haze: { value: new T.Vector4(0, 0, 0, 0) } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `uniform sampler2D map; uniform float o; uniform float bottom; uniform float NH; uniform float k; uniform vec4 below; uniform vec4 haze; varying vec2 vUv;
void main() {
  if (${GAPVIZ ? 1 : 0} > 0) discard;
  float gx = (vUv.x * 2.0 - 1.0) * k * 160.0 + 160.0, gy = (1.0 - vUv.y) * 200.0;
  float pr = NH - (bottom - gy);
  if (pr >= NH && below.a > 0.5) { gl_FragColor = vec4(below.rgb, 1.0); return; }   // (the original look: the ground colour below, as it paints it; no seam where the land ends)
  if (pr < 0.0 || pr >= NH) discard;
  vec4 t = texture2D(map, vec2((o + gx) / 1024.0, (NH - pr) / NH));
  if (t.a < 0.5) discard;
  gl_FragColor = vec4(mix(t.rgb, haze.rgb, haze.a), 1.0);   // (the distance's fade, sRGB)
}`,
      });
      this.strip = new T.Mesh(new T.PlaneGeometry(2, 2), this.stripMat); this.strip.frustumCulled = false;
      // (the original look) the sky as the original paints it: its colour on each row, from the game's own
      // picture, across the whole view, following the horizon (bottom: game row under the horizon sprites)
      this.bandData = new Uint8Array(256 * 4); this.bandTex = new T.DataTexture(this.bandData, 256, 1, T.RGBAFormat);
      this.bandMat = new T.ShaderMaterial({
        depthTest: false, depthWrite: false,
        uniforms: { map: { value: this.bandTex }, yb: { value: 0 }, tt: { value: 0 }, bottom: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `uniform sampler2D map; uniform float yb; uniform float tt; uniform float bottom; varying vec2 vUv;
void main() {
  float py = clamp(floor((1.0 - vUv.y) * 200.0 - bottom) + yb + 1.0, tt, yb);
  gl_FragColor = vec4(texture2D(map, vec2((py + 0.5) / 256.0, 0.5)).rgb, 1.0);
}`,
      });
      this.band = new T.Mesh(new T.PlaneGeometry(2, 2), this.bandMat); this.band.frustumCulled = false;
      this.bandScene = new T.Scene(); this.bandScene.add(this.band);
      this.stripScene = new T.Scene(); this.stripScene.add(this.strip);
      // behind it, a sky dome: the picture's plain sky colour is see-through, and the dome shades it from a
      // pale horizon to a deeper zenith with a glow around the sun (tinted from the track's sky colour)
      this.domeMat = new T.ShaderMaterial({
        depthTest: false, depthWrite: false, side: T.DoubleSide,   // (both: the water's mirror image turns it inside out)
        uniforms: { zenith: { value: new T.Color() }, horizon: { value: new T.Color() }, mid: { value: new T.Color() }, useMid: { value: 0 }, sunDir: { value: new T.Vector3(0, 1, 0) }, glow: { value: OG ? 0 : 1 }, ...root.StuntsLight.U },
        vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      });
      // (its colour in a direction, also for the clouds far off: hires-clouds.js)
      const DOME = root.StuntsLight.dome = { U: this.domeMat.uniforms, AT: `uniform vec3 zenith; uniform vec3 horizon; uniform vec3 mid; uniform float useMid; uniform vec3 sunDir; uniform float glow;
vec3 domeAt( vec3 d ) {
  float h = max(d.y, 0.0);
  vec3 c = useMid > 0.5 ? (h < 0.18 ? mix(horizon, mid, smoothstep(0.0, 0.18, h)) : mix(mid, zenith, smoothstep(0.18, 0.9, h))) : mix(horizon, zenith, 1.0 - exp(-h * 4.5));   // (the original look: pale at the horizon, the game's sky colour, deep overhead)
  float s = max(dot(d, sunDir), 0.0);
  return c + glow * vec3(1.0, 0.92, 0.78) * (pow(s, 6.0) * 0.18 + pow(s, 120.0) * 0.6 + pow(s, 3000.0) * 6.0);
}` };
      root.StuntsLight.use(LIT => { this.domeMat.needsUpdate = true;   // (by the hour, or as the original's light has it: hires-light.js)
        this.domeMat.fragmentShader = `${DOME.AT} varying vec3 vDir;${LIT ? LIT.SKY : ''}
void main() {${LIT ? '\n  if ( liOn > 0.5 ) { gl_FragColor = LinearTosRGB( vec4( liTone( skyAt( normalize( vDir ) ) ), 1.0 ) ); return; }' : ''}
  gl_FragColor = vec4(domeAt(normalize(vDir)), 1.0);
  if (${GAPVIZ ? 1 : 0} > 0) gl_FragColor = vec4(1.0, 0.0, 1.0, 1.0);
  #include <encodings_fragment>
}`; });
      this.dome = new T.Mesh(new T.SphereGeometry(200000, 48, 24), this.domeMat); this.dome.frustumCulled = false;
      this.domeScene = new T.Scene(); this.domeScene.add(this.dome);
      this.hd = new Map();   // scenery -> high-resolution horizon (horizons/<name>_hd.png), if there is one
      for (let i = 0; i < SCENERY.length; i++) this.horizonHD(i);   // (loaded ahead of the first race)
      // layer 1: what the grass map sees (land and track, no cars or sky)
      // (only the ground, the land shapes and flat track pieces: grass grows on under bridges and buildings)
      for (const m of [this.ground, this.dynFlat.mesh]) m.layers.enable(1);
      this.grass = null; this.applyFx();
      this.aoPass = !OG && root.StuntsAO && /[?&](ao|full)\b/.test(Q) ?   // (off unless ?ao or ?full: a pass over the whole picture each frame, for little to see, issue 37)
         new root.StuntsAO(r) : null;
      this.seq = LEAN ? this.I[1] : -1; this.lastFrame = 0; this.fx = { lag: 0, still: false, moved: -1e9 };   // (LEAN: no picture before the game has drawn one. An empty one stood first, and waited for every shader)
      r.domElement.addEventListener('webglcontextrestored', () => this.restored());
      this.prewarm(LEAN); if (LEAN) root.StuntsSurprise.load(this);
    }

    // The graphics chip taken away and given back (a phone back from another app, its driver started anew): three.js makes its own things
    // again (its listener ran before this one), but the shadow maps, the headlights' picture and the mirrors were made by hand here:
    // forgotten, not freed (they went with the old chip), and made as they are next wanted. With the dead ones every draw was refused
    restored() {
      for (const l of [this.sun, this.nearSun, ...(this.carSuns || [])]) if (l) { l.shadow.map = null; l.shadow.needsUpdate = true; l.userData.parked = false; }
      this.early.lost(); root.StuntsLight.lost(); root.StuntsSurprise.lost(); this.shadowHw(!/[?&]shpack\b/.test(Q)); if (!/[?&]shevery\b/.test(Q)) this.shadowSkip();
      this.farAt = this.shHeld = this.reflRT = this.roadRT = this.readyFor = null; this.farDirty = true; REFL.on.value = 0; REFL.tex.value = null;
      const P = this.prof; if (P) { P.q = null; P.pend.length = P.pool.length = P.lags.length = 0; if (P.gpu) this.r.getContext().getExtension('EXT_disjoint_timer_query_webgl2'); }   // (the performance box's clocks too)
    }

    // The Effects menu's switches (fx.js), live: the shadow maps on or off (every material compiled again: its shader
    // differs), the grass made the first time it's wanted, then only shown or not
    applyFx() {
      if (!this.modern) return;
      const r = this.r, sh = FX.shadows && fxLow() < 2 && !/[?&]noshadow\b/.test(Q);
      if (r.shadowMap.enabled !== sh) { r.shadowMap.enabled = sh; this.scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) { m.needsUpdate = true; if (m.userData.refl) m.userData.refl.needsUpdate = true; } }); }
      this.setHour();
      const grass = root.StuntsGrass && /[?&]grass/.test(Q);   // (an experiment kept behind its switch: taken out of the Effects menu, it did not look right)
      if (grass && !this.grass) this.grass = this.grassKept || [
        new root.StuntsGrass(r, this.scene, { R: 1200, CELL: 32, PER: 56, FADE: 0.5 }),                                       // dense, near
        new root.StuntsGrass(r, this.scene, { R: 5200, CELL: 150, PER: 72, SIZE: 2.4, R0: 800, FADE: 0.35, MAPN: 1024, every: 24, GROW: true }),   // to the horizon
      ];
      if (!grass && this.grass) { for (const g of this.grass) g.mesh.visible = false; this.grassKept = this.grass; this.grass = null; }
    }

    hourCan() { return LEAN; }
    // (the hour and the weather chosen; and whether going over to them now means new shaders, so a wait before anything of it is seen (fx.js says so meanwhile), and whether that wait is over)
    hourOf() { const S = root.StuntsSurprise, g = LEAN && S.wants(FX), w = g ? g.weather : 'clear', h = g ? g.hour : 'original'; return { h: h === 'original' && w !== 'clear' ? 'day' : h, w }; }
    hourSlow() { if (!LEAN || this.r.domElement.hidden) return false; const L = root.StuntsLight, W = root.StuntsWeather, { h, w } = this.hourOf(); return (h === 'original') !== (L.name === 'original') || w !== 'clear' && !W.on; }
    hourDone() { return !this.pvHold && this.early.done(); }
    // The time of day (hires-light.js), live: 'original' and the hours change every shader's text, two hours nothing but values. Only with
    // the original look's own shader (LEAN): the others have no such light
    // And the weather (hires-weather.js), which stands on it: with 'original' chosen, by midday's
    setHour() {
      const L = root.StuntsLight, W = root.StuntsWeather, S = root.StuntsSurprise, { h, w } = this.hourOf();
      if (L.name === h && W.name === w) return;
      const was = L.writes; W.set(w); L.set(h);
      if (was !== L.writes && this.seq != null) this.prewarm(!S.racing());   // (at once, under the menu: not in the middle of a race)
    }

    // Every shader compiled up front, while the game loads, and again once a track's shapes are in: compiled at
    // first use instead, each new kind of thing on screen (a menu's car, a track) stalled a frame, a long one on
    // slower GPUs (the Steam Deck), and a palette fade caught in the stall showed a frame of wrong colours
    // (all handed over first, then asked for; ahead: nothing is drawn with them yet, the asking left to whoever does)
    prewarm(ahead) {
      const t0 = performance.now(), l = [[this.scene, this.cam], [this.domeScene, this.cam], [this.skyScene, this.skyCam], [this.bandScene, this.skyCam], [this.stripScene, this.skyCam]].filter(x => x[0] && x[1]), seen = new Set();
      for (const [sc, cam] of l) sc.traverse(o => { for (const m of [].concat(o.material || [])) { const k = m.uuid + !!o.isInstancedMesh; if (!seen.has(k)) { seen.add(k); this.early.hand(() => this.compile(sc, cam, o, m)); } } });
      if (!ahead) for (const [sc, cam] of l) try { this.r.compile(sc, cam); } catch (_) {}
      this.prewarmMs = (this.prewarmMs || 0) + Math.round(performance.now() - t0);
    }

    // The shaders of a picture of their own (the roads' mirror, the headlights' depths) for all that ever comes into it, made with the first such
    // picture: what the game itself draws comes near it only here and there, and its shader made then stopped the race for 25 to 45 ms.
    // k: which picture; os: [thing, its material there]; made anew when they are written anew, or shadows go on or off
    ready(k, sc, cam, os) {
      const R = this.readyFor || (this.readyFor = {}), key = root.StuntsLight.writes + ':' + this.r.shadowMap.enabled; if (R[k] === key) return; R[k] = key;
      for (const [o, m] of os) if (o) this.compile(sc, cam, o, m || o.material);
    }
    // (one thing's shader, for the material given)
    compile(sc, cam, o, m) { sc.traverse = f => f(Object.create(o, { material: { value: m } })); try { this.r.compile(sc, cam); } catch (_) {} finally { delete sc.traverse; } }
    // (one thing drawn for the first time, its corners all in one place: nothing to see. A chip finishes a shader only as it is first drawn with, for that
    // kind of picture and corners, half a second for a large one in software; a race's first picture waited for all of them. to: the picture; none: the screen)
    first(sc, cam, o, m, to) {
      const r = this.r, sm = r.shadowMap, P = this.prof, on = P && P.on, A = o.geometry.attributes, g = o.geometry.isInstancedBufferGeometry ? new T.InstancedBufferGeometry() : new T.BufferGeometry(), was = [r.getRenderTarget(), r.autoClear, sm.autoUpdate, sm.needsUpdate];
      for (const k in A) g.setAttribute(k, new (A[k].isInstancedBufferAttribute ? T.InstancedBufferAttribute : T.BufferAttribute)(new A[k].array.constructor(3 * A[k].itemSize), A[k].itemSize, A[k].normalized));
      const x = Object.create(o, { geometry: { value: g }, material: { value: m }, visible: { value: true }, frustumCulled: { value: false }, count: { value: 1 }, children: { value: [] } }), lights = sc.children.filter(l => l.isLight), bare = lights.filter(l => l.shadow && !l.shadow.map), d = root.StuntsLight.blank(r).d;
      for (const l of bare) l.shadow.map = { texture: d };   // (no shadow map yet: an empty slot, and the chip refuses to draw)
      r.autoClear = sm.autoUpdate = sm.needsUpdate = false; r.setRenderTarget(to || null); if (P) P.on = false;
      try { r.render(Object.create(sc, { children: { value: lights.concat(x) } }), Object.create(cam)); } finally { if (P) P.on = on; for (const l of bare) l.shadow.map = null; r.setRenderTarget(was[0]); r.autoClear = was[1]; sm.autoUpdate = was[2]; sm.needsUpdate = was[3]; g.dispose(); }
    }

    // (the materials a track will be drawn with, and the one for its shadows: hires-surprise.js makes their shaders before there is a track)
    trackMats() { return [this.matPair, depthNoSee()]; }
    trackAttrs(g) { for (const [k, n] of Object.entries({ position: 3, color: 3, normal: 3, rank: 1, pat: 1, lofs: 3, c2: 2, f0: 3, fn: 3, nocast: 1, spin: 1 })) g.setAttribute(k, new T.Float32BufferAttribute(new Float32Array(3 * n), n)); g.setAttribute('isec', new T.InstancedBufferAttribute(new Float32Array(1), 1)); }   // (as shapeGeo and the pieces' sectors have them)
    // (and what a race's first picture adds of its own: sparks, tyre marks, the cars' contact and tunnel shadows; not seen yet)
    extras() { this.explosions(this.fxNow || performance.now(), false, this.cam.matrixWorld); this.tyreMarks(false, []); this.contactShadows(false, []); this.tunnelShadows(false, []); }

    // (what the track's pieces are made with, but for the track itself: the detail, and the windows' numbers for the light by the hour)
    madeWith() { return (FX.detail ? 'detail' : '') + (LIT ? 'lit' : ''); }
    // static track meshes, one instanced mesh per (shape, paint job)
    buildWorld() {
      const W = this.W, H_ = H, n = W[1]; this.madeFor = this.madeWith(); this.shapesGood = new Map();
      for (const m of this.statics.children) { if (m.dispose) m.dispose(); letGo(m.userData); }
      this.statics.clear();
      if (!this.loStatics) { this.loStatics = new T.Group(); this.scene.add(this.loStatics); }
      for (const m of this.loStatics.children) m.dispose && m.dispose();
      this.loStatics.clear();
      this.wkey = new Map(); this.terrain = new Set(); this.water = null; this.roofs = []; this.roofStrips = null; this.skyKeep = null; this.domeEased = false;
      // (no piece of the game's reaches further than 1125 from its middle, in any of its versions: one that does is no piece, but what lies now where one
      // was, and is left out, not drawn across the sky)
      const known = new Map(), sane = ptr => { if (!known.has(ptr)) { const m = this.mem, va = this.far(ptr + 2); let ok = true; for (let q = va, e = va + this.rw(ptr) * 6; q < e && ok; q += 2) ok = Math.abs(this.s16(m[q] | m[q + 1] << 8)) <= 2048; known.set(ptr, ok); } return known.get(ptr); };
      const groups = new Map();
      for (let i = 0; i < n; i++) {
        const o = H_.WHDR + i * H_.WENT, hi = W[o], paint = W[o + 2], layer = W[o + 7] ? LAYER : 0;
        if (!sane(hi)) continue;
        if (!layer) this.terrain.add(hi);
        const k = hi + ':' + paint + ':' + layer;
        if (!groups.has(k)) groups.set(k, { hi, paint, layer, list: [] });
        groups.get(k).list.push(o);
      }
      const M = new T.Matrix4(), R = new T.Matrix4();
      // the track's extent (for the track menu's overview)
      const box = this.worldBox = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, y1: 0 };
      for (let pass = 0; pass < 2 && box.x0 > box.x1; pass++) for (let i = 0; i < n; i++) {
        const o = H_.WHDR + i * H_.WENT, x = W[o + 3], z = -W[o + 5];
        if (!pass && !W[o + 7]) continue;   // the track pieces (else everything)
        box.x0 = Math.min(box.x0, x); box.x1 = Math.max(box.x1, x); box.z0 = Math.min(box.z0, z); box.z1 = Math.max(box.z1, z); box.y1 = Math.max(box.y1, W[o + 4]); }
      if (!n) this.worldBox = null;
      { const m = this.mapBox = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
        for (let i = 0; i < n; i++) { const o = H_.WHDR + i * H_.WENT, x = W[o + 3], z = -W[o + 5]; m.x0 = Math.min(m.x0, x - 512); m.x1 = Math.max(m.x1, x + 512); m.z0 = Math.min(m.z0, z - 512); m.z1 = Math.max(m.z1, z + 512); } }
      // pieces overlap their neighbours a little (below), but not at a crest: where a road climbs to a tile's edge and the
      // next piece goes on at that height (a slope up a hill into a hilltop ramp, a ramp's top into an elevated deck), the
      // one overhanging floated over the other's last bit of climb, and the inside of the hill showed under its lip as a
      // hairline of sky. Each piece's edges: their height at the tile's boundary, and whether its surface climbs to it.
      const edges = new Map(), noLap = new Map(), gc = new Map(), v3 = new T.Vector3(), Rm = new T.Matrix4(), ends = new Map(), buried = new Map();
      const geoOf = (hi, paint, layer) => { const k = hi + ':' + paint + ':' + layer; if (!gc.has(k)) gc.set(k, this.shapeGeo(hi, Math.max(0, paint), layer, this.shapeOnce(hi, Math.max(0, paint), true))); return gc.get(k); };   // (without the added detail: how pieces meet is the game's faces' matter)
      for (let i = 0; i < n; i++) {
        const o = H_.WHDR + i * H_.WENT, g = sane(W[o]) && geoOf(W[o], W[o + 2], W[o + 7] ? LAYER : 0);
        if (!g || g.userData.flat || !W[o + 7]) continue;   // (track pieces only: the scenery, the map's edge fences, keeps its overlap)
        const pos = g.getAttribute('position'), cx = W[o + 3], cz = -W[o + 5], y0 = W[o + 4];
        Rm.makeRotationY(-W[o + 6] * Math.PI * 2 / 1024);
        const vs = [];
        for (let k = 0; k < pos.count; k++) { v3.fromBufferAttribute(pos, k).applyMatrix4(Rm); vs.push([v3.x + cx, v3.y + y0, v3.z + cz]); }
        const mine = new Map();
        for (const [x, y, z] of vs) for (const [ax, a, b] of [[0, x, z], [2, z, x]]) {
          const B = Math.round(a / 1024) * 1024; if (Math.abs(a - B) > 6 || y < 20) continue;
          const key = ax + ':' + B + ':' + Math.floor(b / 1024), e = mine.get(key) || { i, side: Math.sign(B - (ax ? cz : cx)), h: 0, inc: false, ax, B, lat: Math.floor(b / 1024) };
          e.h = Math.max(e.h, y); mine.set(key, e);
        }
        for (const e of mine.values()) {
          // (climbing to it: an upward-facing face of it, tilted along the way across the edge, touching the edge at its top;
          // not a deck's flat top, its underside or its pillars)
          e.inc = false;
          for (let k = 0; k + 2 < vs.length && !e.inc; k += 3) {
            const [a, b, c] = [vs[k], vs[k + 1], vs[k + 2]];
            const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
            let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const L = Math.hypot(nx, ny, nz) || 1; nx /= L; ny /= L; nz /= L;
            if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
            if (ny < 0.5 || Math.abs(e.ax ? nz : nx) < 0.03 || Math.abs(e.ax ? nz : nx) < Math.abs(e.ax ? nx : nz)) continue;   // (tilted along the way, not across it: a banked corner's road leans sideways, and its ends meet the next piece as any road does)
            e.inc = [a, b, c].some(([x, y, z]) => Math.abs((e.ax ? z : x) - e.B) < 6 && y > e.h - 20 && Math.floor((e.ax ? x : z) / 1024) === e.lat);
          }
          const key = e.ax + ':' + e.B + ':' + e.lat; if (!edges.has(key)) edges.set(key, []); edges.get(key).push(e);
        }
        // (and its end faces: the polygons lying flat in a tile's boundary plane, each known by its rank attribute's value;
        // their extent along the boundary and in height, their area, and whether one-sided, a solid's skin; see below)
        const rk = g.getAttribute('rank'), fn = g.getAttribute('fn'), mineE = new Map();
        for (let k = 0; k + 2 < vs.length; k += 3) for (const ax of [0, 2]) {
          const t = [vs[k], vs[k + 1], vs[k + 2]], B = Math.round(t[0][ax] / 1024) * 1024, side = Math.sign(B - (ax ? cz : cx));
          if (!side || t.some(p => Math.abs(p[ax] - B) > 6)) continue;
          const id = rk.getX(k), key = ax + ':' + B + ':' + id;
          const c = mineE.get(key) || { i, id, plane: ax + ':' + B, side, one: Math.hypot(fn.getX(k), fn.getY(k), fn.getZ(k)) > 0.5, b: [1e9, -1e9, 1e9, -1e9], area: 0 };
          for (const p of t) { c.b[0] = Math.min(c.b[0], p[2 - ax]); c.b[1] = Math.max(c.b[1], p[2 - ax]); c.b[2] = Math.min(c.b[2], p[1]); c.b[3] = Math.max(c.b[3], p[1]); }
          const [a, b, d] = t.map(p => [p[2 - ax], p[1]]); c.area += Math.abs((b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1])) / 2;
          mineE.set(key, c);
        }
        for (const c of mineE.values()) if (c.area > 1) { if (!ends.has(c.plane)) ends.set(c.plane, []); ends.get(c.plane).push(c); }
      }
      for (const list of edges.values()) for (const a of list) for (const b of list)
        if (a.i !== b.i && a.side === -b.side && Math.abs(a.h - b.h) < 15 && (a.inc || b.inc)) {
          const L = noLap.get(a.i) || []; if (!L.some(q => q.ax === a.ax && q.B === a.B)) L.push({ ax: a.ax, B: a.B, h: a.h, lat: a.lat }); noLap.set(a.i, L);
        }
      this.noLap = noLap;   // (for checking)
      // an end face buried in the next piece is not drawn: where an elevated road runs on, each piece's end wall stands
      // (the overlap: a little way) inside the next one, hidden behind that one's side wall but touching it all down one
      // edge. With multisampling a pixel's samples on that edge can take the hidden face (its depth there read off the
      // face's plane at the pixel's centre, past the edge, where the plane comes out in front of the wall: the software
      // renderer does; no depth bias cures it, the further off the more it would take): a pixel-wide dashed seam in the
      // end face's darker brown down every joint of a long wall (issue 37). Buried: within the rectangle of a one-sided
      // end face of the piece across the boundary; an end standing open (an elevated road's, next to a bridge) is kept
      for (const list of ends.values()) for (const a of list) for (const b of list)
        if (a.i !== b.i && a.side === -b.side && b.one && b.area > 0.98 * (b.b[1] - b.b[0]) * (b.b[3] - b.b[2]) && a.b[0] > b.b[0] - 6 && a.b[1] < b.b[1] + 6 && a.b[2] > b.b[2] - 6 && a.b[3] < b.b[3] + 6) {
          if (!buried.has(a.i)) buried.set(a.i, new Set()); buried.get(a.i).add(a.id); }
      this.buried = buried;   // (for checking)
      // each shape's copies in blocks of 8x8 tiles, each block a mesh of its own with a sphere round its copies: the views and
      // the shadow maps draw only the blocks they reach (one mesh for the whole track was drawn whole into every one; issue 37)
      const chunks = [];
      for (const gr of groups.values()) {
        const by = new Map();
        // (the copies with the same end faces buried together: one geometry without them)
        for (const o of gr.list) { const cut = buried.get((o - H_.WHDR) / H_.WENT), ck = Math.floor(W[o + 3] / 8192) + ',' + Math.floor(-W[o + 5] / 8192) + ':' + (cut ? [...cut].sort((a, b) => a - b).join('.') : '');
          if (!by.has(ck)) by.set(ck, { cut, list: [] }); by.get(ck).list.push(o); }
        for (const { cut, list } of by.values()) chunks.push({ hi: gr.hi, paint: gr.paint, layer: gr.layer, list, cut });
      }
      for (const gr of chunks) {
        const whole = this.shapeGeo(gr.hi, Math.max(0, gr.paint), gr.layer);
        if (!whole) continue;
        const geo = gr.cut ? withoutFaces(whole, gr.cut) : whole;
        if (!geo.boundingSphere) geo.computeBoundingSphere();
        { const c = new T.Vector3(); for (const o of gr.list) c.add(v3.set(W[o + 3], W[o + 4], -W[o + 5])); c.divideScalar(gr.list.length);
          let rr = 0; for (const o of gr.list) rr = Math.max(rr, c.distanceTo(v3.set(W[o + 3], W[o + 4], -W[o + 5])));
          gr.sphere = new T.Sphere(c, rr + (geo.boundingSphere.center.length() + geo.boundingSphere.radius) * 1.01 + 8); }
        gr.isec = new T.InstancedBufferAttribute(new Float32Array(gr.list.length), 1).setUsage(T.DynamicDrawUsage);
        const im = new ChunkMesh(withSec(geo, gr), this.matPair, gr.list.length);
        gr.inst = gr.list.map(o => [W[o + 3], W[o + 4], -W[o + 5], -W[o + 6] * Math.PI * 2 / 1024]);
        gr.unk = geo.boundingBox || (geo.computeBoundingBox(), geo.boundingBox);
        gr.unk = Math.max(-gr.unk.min.x, gr.unk.max.x, -gr.unk.min.z, gr.unk.max.z) > 0x280 ? 0x800 : 0x400;
        gr.low = gr.list.every(o => W[o + 4] + geo.boundingBox.max.y <= 0);   // (nothing of it over the level ground, as a flat road: see reflect)
        im.castShadow = !geo.userData.flat && !geo.userData.fence; if (geo.userData.fence) { im.renderOrder = 1; gr.sphere.radius += 700; }   // (the edge fence: after what is seen through it; its shadow, long at sunset, its own)
        im.receiveShadow = true; im.frustumCulled = true; im.customDepthMaterial = depthNoSee();
        im.userData = gr; if (!gr.layer || geo.userData.flat || this.isHillRoad(gr.hi)) im.layers.enable(1);   // (a road up a hill too: its verges are the hill's grass)
        // (its shadow is its own, from the shape drawn: the game's low-detail shapes for the distance, cast instead to save
        // triangles, left out whole parts (a windmill's sails and most of its body, a barn's roof, ramps entirely))
        const bb = geo.boundingBox, slope = (this.isTerrain(gr.hi) || this.isHillRoad(gr.hi)) && bb.max.y - bb.min.y > 1;
        gr.list.forEach((o, j) => {
          M.makeTranslation(W[o + 3], W[o + 4], -W[o + 5]).multiply(R.makeRotationY(-W[o + 6] * Math.PI * 2 / 1024));
          // pieces overlap their neighbours a little: no cracks between tiles, as where a ramp meets the flat road
          // (the same colour meeting, so the overlap itself does not show)
          // (track pieces too: road meets road at their edges, and a hairline of grass showed between them)
          const nl = noLap.get((o - H_.WHDR) / H_.WENT);
          if (slope || geo.userData.fence) {}   // (a hill's slopes (and a road up one): their edges meet their neighbours' exactly; grown, a slope's edge stands off the next one's, sky showing between. The edge fence too: two layers of netting at each joint showed as a dark stripe)
          else if (!nl) { const dk = geo.userData.deck; M.multiply(new T.Matrix4().makeScale(dk ? dk[0] : 1.006, 1, geo.userData.roofed || dk && dk[1] === 1 ? 1 : 1.006)); }   // (a tunnel's see-through roof not along its length: two layers of it at each joint showed as a dark, flickering outline)
          else {   // (a crest on one side or both: that edge kept exactly on the boundary, the overlap all on the other side)
            const c = [W[o + 3], -W[o + 5]], sc = [1.006, 1.006], sh = [0, 0];
            for (const ax of [0, 1]) { const bs = nl.filter(q => (q.ax ? 1 : 0) === ax); if (bs.length > 1) sc[ax] = 1; else if (bs.length) sh[ax] = -(bs[0].B - c[ax]) * 0.006; }
            M.makeTranslation(c[0] + sh[0], W[o + 4], c[1] + sh[1]).multiply(new T.Matrix4().makeScale(sc[0], 1, sc[1])).multiply(R.makeRotationY(-W[o + 6] * Math.PI * 2 / 1024));
          }
          im.setMatrixAt(j, M);
          if (geo.userData.roofBox) this.roofs.push({ m: M.clone(), b: geo.userData.roofBox });
          const ent = { im, j, m: M.clone(), x: W[o + 3], y: W[o + 4], z: W[o + 5] };
          for (const [p, v] of [[W[o], ent], [W[o + 1], { lo: true, x: ent.x, y: ent.y, z: ent.z }]]) {
            if (!this.wkey.has(p)) this.wkey.set(p, []);
            if (v.lo && W[o + 1] === W[o]) continue;
            this.wkey.get(p).push(v);
          }
        });
        im.instanceMatrix.needsUpdate = true;
        if (gr.list.length > 1) { const r = (geo.boundingSphere.center.length() + geo.boundingSphere.radius) * 1.01 + (geo.userData.fence ? 708 : 8); im.copies = new Float32Array(gr.list.flatMap(o => [W[o + 3], W[o + 4], -W[o + 5], r])); }   // (each copy's own sphere, as roomy as the block's: x, y, z, r)
        this.statics.add(im);
      }
      this.hidden = []; this.giDirty = this.farDirty = true; this.warmWorld = true; this.secN = -1;   // (viewSectors: all worked out again)
    }

    // Baked light (L), at the first frame it is wanted after a track is built: the track lit by the whole sky, seen from
    // 64 directions spread over it (more of them high up, as the sky's light comes more from there). From each, the
    // track's depth (orthographic, its whole extent); then every cell of the volume over the track counts the
    // directions it can see the sky in (nothing nearer the sky at its place in that view), as a share, summed in a
    // half-float target. The view straight down also gives the ground's colour under each cell, fading with height.
    // Needs float colour targets (WebGL2 with EXT_color_buffer_float): without them, no baked light.
    bakeGI() {
      const r = this.r, gl = r.getContext(), t0 = performance.now();
      this.giDirty = false;
      if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) { this.giAvail = false; return; }
      const mb = this.mapBox; if (!mb || mb.x0 > mb.x1) return;
      let ytop = 0; for (const im of this.statics.children) { const g = im.geometry; if (!g.boundingBox) g.computeBoundingBox();
        for (const e of im.userData.inst || []) ytop = Math.max(ytop, e[1] + g.boundingBox.max.y); }
      const lo = new T.Vector3(mb.x0, -64, mb.z0), size = new T.Vector3(mb.x1 - mb.x0, Math.min(ytop, 6000) + 400, mb.z1 - mb.z0);
      const NX = Math.min(480, Math.ceil(size.x / 64)), NZ = Math.min(480, Math.ceil(size.z / 64)), NY = 40, TX = 8, TY = 5;
      const N = 64, DM = 1024;
      if (!this.giRT || this.giRT.width !== NX * TX || this.giRT.height !== NZ * TY) {
        if (this.giRT) this.giRT.dispose();
        this.giRT = new T.WebGLRenderTarget(NX * TX, NZ * TY, { type: T.HalfFloatType, format: T.RGBAFormat, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false, stencilBuffer: false });
      }
      if (!this.giDM) {
        this.giDM = new T.WebGLRenderTarget(DM, DM, { minFilter: T.NearestFilter, magFilter: T.NearestFilter });
        this.giDM.depthTexture = new T.DepthTexture(DM, DM); this.giDM.depthTexture.type = T.UnsignedIntType;
        this.giOver = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, fog: false });
        this.giAcc = new T.ShaderMaterial({
          uniforms: { tD: { value: null }, tC: { value: null }, vp: { value: new T.Matrix4() }, lo: { value: new T.Vector3() }, size: { value: new T.Vector3() },
            res: { value: new T.Vector3() }, tiles: { value: new T.Vector2(TX, TY) }, w: { value: 0 }, down: { value: 0 }, ground: { value: new T.Color() }, depthSpan: { value: 1 } },
          vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
          fragmentShader: `uniform sampler2D tD; uniform sampler2D tC; uniform mat4 vp; uniform vec3 lo; uniform vec3 size; uniform vec3 res; uniform vec2 tiles;
uniform float w; uniform float down; uniform vec3 ground; uniform float depthSpan;
void main() {
  vec2 px = gl_FragCoord.xy, tile = floor(px / res.xz), xz = px - tile * res.xz;
  float layer = tile.y * tiles.x + tile.x;
  vec3 p = lo + vec3(xz.x, layer + 0.5, xz.y) / vec3(res.x, res.y, res.z) * size;
  vec4 c = vp * vec4(p, 1.0); vec3 n = c.xyz / c.w * 0.5 + 0.5;
  float vis = 0.0;
  // (four taps a texel apart: a softer edge where a cell sits at a shadow's border in this direction)
  for (int i = 0; i < 4; i++) { vec2 o = (vec2(float(i - (i / 2) * 2), float(i / 2)) - 0.5) / ${DM}.0;
    vis += n.z <= texture2D(tD, n.xy + o).r + 0.0004 ? 0.25 : 0.0; }
  vec3 rgb = vec3(0.0);
  if (down > 0.5) { float d = texture2D(tD, n.xy).r; vec3 a = d >= 0.99999 ? ground : texture2D(tC, n.xy).rgb;
    float h = max(0.0, (n.z - min(d, 1.0)) * -depthSpan); h = d >= 0.99999 ? p.y : h;
    rgb = a * exp(-h / 260.0); }
  gl_FragColor = vec4(rgb, vis * w);
}`,
          depthTest: false, depthWrite: false, blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneFactor,
          blendEquationAlpha: T.AddEquation, blendSrcAlpha: T.OneFactor, blendDstAlpha: T.OneFactor });
        this.giQuad = new T.Mesh(new T.PlaneGeometry(2, 2), this.giAcc); this.giQuad.frustumCulled = false;
        this.giQS = new T.Scene(); this.giQS.add(this.giQuad); this.giQC = new T.Camera();
      }
      const U = this.giAcc.uniforms;
      U.lo.value.copy(lo); U.size.value.copy(size); U.res.value.set(NX, NY, NZ); U.tD.value = this.giDM.depthTexture; U.tC.value = this.giDM.texture;
      U.ground.value.copy(this.groundMat.color);
      // (the scene with only the track in it: everything else hidden for the bake, put back after)
      const vis = this.scene.children.map(c => c.visible), prevT = r.getRenderTarget(), sm = r.shadowMap.autoUpdate, ac = r.autoClear, cc = r.getClearColor(new T.Color()), ca = r.getClearAlpha();
      for (const c of this.scene.children) c.visible = c === this.statics;
      // (and not the clouds: scenery shapes too, up in the sky, they darkened everything under them)
      const clouds = this.statics.children.filter(im => im.visible && im.userData.hi != null && this.isCloud({ ptr: im.userData.hi, paint: Math.max(0, im.userData.paint) }));
      for (const im of clouds) im.visible = false;
      const fog = this.scene.fog; this.scene.fog = null; this.scene.overrideMaterial = this.giOver; r.shadowMap.autoUpdate = false;
      const ctr = lo.clone().addScaledVector(size, 0.5), R = size.length() * 0.5 + 200;
      const cam = new T.OrthographicCamera(-R, R, R, -R, 1, R * 2 + 400);
      r.setRenderTarget(this.giRT); r.setClearColor(0x000000, 0); r.clear(true, false, false);
      for (let i = 0; i < N; i++) {
        // (directions: cosine-weighted over the sky, a Fibonacci spiral; the first straight up)
        const u = (i + 0.5) / N, rad = Math.sqrt(u) * (i ? 1 : 0), phi = i * 2.39996323, y = Math.sqrt(1 - rad * rad);
        const d = new T.Vector3(Math.cos(phi) * rad, y, Math.sin(phi) * rad);
        cam.position.copy(ctr).addScaledVector(d, R + 200); cam.up.set(0, 0, 1); if (Math.abs(d.y) < 0.99) cam.up.set(0, 1, 0);
        cam.lookAt(ctr); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
        r.setRenderTarget(this.giDM); r.setClearColor(0x000000, 0); r.autoClear = true; r.render(this.scene, cam);
        U.vp.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); U.w.value = 1 / N; U.down.value = i ? 0 : 1; U.depthSpan.value = cam.far - cam.near;
        r.setRenderTarget(this.giRT); r.autoClear = false; r.render(this.giQS, this.giQC);
      }
      for (const im of clouds) im.visible = true;
      this.scene.overrideMaterial = null; this.scene.fog = fog; this.scene.children.forEach((c, k) => { c.visible = vis[k]; });
      r.shadowMap.autoUpdate = sm; r.autoClear = ac; r.setClearColor(cc, ca); r.setRenderTarget(prevT);
      GI_U.tGI.value = this.giRT.texture; GI_U.giMin.value.copy(lo); GI_U.giSize.value.copy(size); GI_U.giRes.value.set(NX, NY, NZ); GI_U.giTiles.value.set(TX, TY);
      this.giAvail = true; this.giMs = Math.round(performance.now() - t0);
    }
    giFrame() {
      if (this.warmWorld) { this.warmWorld = false; this.prewarm(); }   // (the track's own shapes' shaders, before its first frame)
      if (root.location && /[?&]gidebug=(\d)/.test(root.location.search)) GI_U.giDbg.value = +/[?&]gidebug=(\d)/.exec(root.location.search)[1];
      if (this.giOn && this.giDirty && this.statics.children.length) this.bakeGI();
      GI_U.giOn.value = this.giOn && this.giAvail && !this.giDirty ? 1 : 0;
    }

    // The original draws some one-sided faces from both sides, depending on the direction it looks at a piece
    // from (transformed_shape_op: when the piece is not round the camera, the view direction in the piece's
    // own axes picks one of 32 sectors; a face whose cull2 mask has that sector skips the facing test). Per
    // static instance here: its sector + 1 (0: round the camera, the facing test for all).
    viewSectors() {
      // (the camera's matrices are set by hand each frame: read, never recomputed from its position)
      const cam = this.cam, VM = cam.matrixWorldInverse, e = cam.matrixWorld.elements;
      // (only when the camera moved, and a block's values sent only when one changed: about 150 uploads a frame, issue 37)
      const was = this.secCam || (this.secCam = new Float64Array(16)); let moved = this.secN !== this.statics.children.length;
      for (let i = 0; i < 16; i++) if (was[i] !== e[i]) { moved = true; was[i] = e[i]; }
      if (!moved) return; this.secN = this.statics.children.length;
      const F = new T.Vector3(-e[8], -e[9], -e[10]).normalize(), cp = this.camPos;
      const m = VM.elements, m0 = m[0], m4 = m[4], m8 = m[8], m12 = m[12], m2 = m[2], m6 = m[6], m10 = m[10], m14 = m[14], turned = this.secOf || (this.secOf = new Map()); turned.clear();
      for (const im of this.statics.children) {
        const gr = im.userData; if (!gr.isec || NOSEC) continue;
        const a = gr.isec.array, L = gr.inst, u = 2 * gr.unk; let ch = false;
        for (let j = 0; j < L.length; j++) {
          const p = L[j], x = p[0], y = p[1], z = p[2], r = p[3]; let s = 0;
          if (F.y <= 0 || y - cp.y >= 0) if (Math.abs(m0 * x + m4 * y + m8 * z + m12) >= u || Math.abs(m2 * x + m6 * y + m10 * z + m14) >= u) {
            // view direction in the piece's axes (the game's: z not mirrored); the same for all that are turned the same way
            s = turned.get(r);
            if (s === undefined) { const c = Math.cos(r), sn = Math.sin(r); turned.set(r, s = 1 + viewSector(c * F.x - sn * F.z, F.y, -(sn * F.x + c * F.z))); }
          }
          if (a[j] !== s) { a[j] = s; ch = true; }
        }
        if (ch) gr.isec.needsUpdate = true;
      }
    }

    // the car select's picture as a texture (the screen, the original picture under the car's see-through
    // pixels), refreshed now and then: what the paint reflects there
    carPicture(car) {
      // (once per car shown, a little after it appears: the picture is still)
      const now = performance.now();
      let ph = 0; for (let i = 0; i < 768; i += 7) ph = (ph * 31 + this.pal[i]) | 0;   // (the palette: a fade in or out)
      const key = car + ':' + ph;
      if (key !== this.carPicCar) { this.carPicCar = key; this.carPicT = now; this.carPicDone = false; }
      if (this.carPicDone || now - this.carPicT < 300) { CARPIC.on.value = this.carPicTex ? 1 : 0; return; }
      this.carPicDone = true;
      // (averaged over 10x10 blocks: broad areas of colour, smooth in the paint, not the wall's speckle)
      const BW = 32, BH = 20;
      if (!this.carPicData) { this.carPicData = new Uint8Array(BW * BH * 4); this.carPicTex = new T.DataTexture(this.carPicData, BW, BH, T.RGBAFormat); this.carPicTex.flipY = false; this.carPicTex.magFilter = this.carPicTex.minFilter = T.LinearFilter; this.carPicTex.wrapS = T.RepeatWrapping; }
      const m = this.mem, p = this.pal, d = this.carPicData, KEY = root.StuntsHires ? root.StuntsHires.KEY : 233;
      d.fill(0); const acc = new Float32Array(BW * BH * 3);
      for (let i = 0; i < 64000; i++) {
        let v = m[0xA0000 + i]; if (v === KEY) v = this.bgU8[i];
        const b = (((i / 320) | 0) / 10 | 0) * BW + ((i % 320) / 10 | 0);
        acc[b * 3] += p[v * 3]; acc[b * 3 + 1] += p[v * 3 + 1]; acc[b * 3 + 2] += p[v * 3 + 2];
      }
      for (let b = 0; b < BW * BH; b++) { for (let k = 0; k < 3; k++) d[b * 4 + k] = acc[b * 3 + k] / 100 * 255 / 63; d[b * 4 + 3] = 255; }
      this.carPicTex.needsUpdate = true; CARPIC.tex.value = this.carPicTex; CARPIC.on.value = 1;
    }

    solidInvisible() {
      if (!this._solidInv) { const a = this.S.trkObjectList + 167 * 14; this._solidInv = new Set([this.rw(a + 4), this.rw(a + 6)]); }
      return this._solidInv;
    }

    // a sky shape made only of light greys is a cloud
    isCloud(o) {
      const sh = this.shape(o.ptr, o.paint);
      if (sh.cloud === undefined) sh.cloud = sh.prims.length > 0 && sh.prims.every(p => Math.max(...p.c) - Math.min(...p.c) < 0.1 && p.c[0] > 0.4);
      return sh.cloud;
    }

    // Windmill sails. The original draws them as a disc of 16 thin wedges round the hub, four of them solid (the
    // blades) and the rest not drawn, the solid ones moving on by one wedge every four game frames (four "paint
    // jobs" of the shape): a turn in steps of 22.5 degrees five times a second. Here the blades are the same solid
    // wedges turned smoothly by the fraction of a step the picture's time is through.
    sailInfo(hi) {
      const sh0 = this.shape(hi, 0), k0 = sh0.key;
      this.sails = this.sails || new Map();
      if (this.sails.has(k0)) return this.sails.get(k0);
      let info = null;
      try {
        const S = [0, 1, 2, 3].map(k => this.shape(hi, k)), n = S[0].prims.length;
        if (S.every(x => x.prims.length === n)) {
          const diff = [];
          for (let i = 0; i < n; i++) {
            const p = S[0].prims[i]; let d = false;
            for (let k = 1; k < 4 && !d; k++) {
              const q = S[k].prims[i];
              if (p.pat !== q.pat || p.tri.length !== q.tri.length) { d = true; break; }
              for (let t = 0; t < p.tri.length; t++) if (Math.abs(p.tri[t] - q.tri[t]) > 0.01) { d = true; break; }
            }
            if (d) diff.push(i);
          }
          if (diff.length >= 8 && diff.every(i => S[0].prims[i].tri.length === 9)) {
            const cnt = new Map();
            for (const i of diff) { const t = S[0].prims[i].tri; for (let k = 0; k < 9; k += 3) { const key = t[k] + ',' + t[k + 1] + ',' + t[k + 2]; cnt.set(key, (cnt.get(key) || 0) + 1); } }
            let hub = null, best = 0; for (const [k, c] of cnt) if (c > best) { best = c; hub = k.split(',').map(Number); }
            const flat = diff.every(i => { const t = S[0].prims[i].tri; return Math.abs(t[2] - hub[2]) < 0.01 && Math.abs(t[5] - hub[2]) < 0.01 && Math.abs(t[8] - hub[2]) < 0.01; });
            if (best === diff.length && flat) {
              const ang = (k) => diff.filter(i => S[k].prims[i].pat !== 0).map(i => { const t = S[k].prims[i].tri; return Math.atan2((t[1] + t[4] + t[7]) / 3 - hub[1], (t[0] + t[3] + t[6]) / 3 - hub[0]); });
              const A0 = ang(0), A1 = ang(1), wrap = d => { d = (d + Math.PI / 4) % (Math.PI / 2); if (d < 0) d += Math.PI / 2; return d - Math.PI / 4; };
              let delta = 1e9; for (const a1 of A1) for (const a0 of A0) { const d = wrap(a1 - a0); if (Math.abs(d) < Math.abs(delta)) delta = d; }
              const e4 = Array.from({ length: 16 }, (_, i) => this.mem[(this.D << 4) + this.S.byte_3C0C6 + i]);
              if (A0.length && A0.length === A1.length && Math.abs(delta) > 0.2 && Math.abs(delta) < 0.6 && e4.every((v, i) => v === i >> 2))
                info = { base: sh0, diff: new Set(diff), hub, delta: Math.sign(delta) * Math.PI / 8, geos: new Map() };   // (a wedge of 16 exactly: as measured it was a little off, and the sails jumped back a few degrees once a quarter turn)
            }
          }
        }
      } catch (_) {}
      this.sails.set(k0, info);
      return info;
    }
    sailShape(si, q) {   // the shape with its blades turned q / 192 of a cycle (a cycle: four steps, a quarter turn)
      const al = q / 48 * si.delta, c = Math.cos(al), sn = Math.sin(al), [hx, hy] = si.hub;
      const prims = [];
      si.base.prims.forEach((p, i) => {
        if (!si.diff.has(i)) { prims.push(p); return; }
        if (p.pat === 0) return;
        const t = Float32Array.from(p.tri);
        for (let k = 0; k < t.length; k += 3) { const x = t[k] - hx, y = t[k + 1] - hy; t[k] = hx + x * c - y * sn; t[k + 1] = hy + x * sn + y * c; }
        prims.push(Object.assign({}, p, { tri: t }));
      });
      return Object.assign({}, si.base, { prims, key: si.base.key + ':sail' + q });
    }

    // (its geometry: only the blades' points move from turn to turn. All else is shared with the first turn made, here and on the graphics chip:
    // each of the 192 turns made whole, twelve new buffers, one turn at every refresh for the first second and more a mill was near, made those pictures 2 to 4 ms longer)
    sailGeo(si, q, layer) {
      if (!si.geos.has(layer)) si.geos.set(layer, []);
      const made = si.geos.get(layer); if (made[q]) return made[q];
      const sh = this.sailShape(si, q), A = made.first; if (!A) return made[q] = made.first = this.shapeGeo(0, 0, layer, sh);
      const g = made[q] = new T.BufferGeometry(), pos = new Float32Array(A.attributes.position.array.length); let v = 0;
      for (const see of [false, true]) for (const p of sh.prims) if (p.pat !== 0 && seeThrough(p.pat) === see) for (let i = 0, t = p.tri; i < t.length; i += 3) { pos[v++] = t[i]; pos[v++] = t[i + 1]; pos[v++] = -t[i + 2]; }   // (in shapeGeo's order)
      for (const k in A.attributes) if (k !== 'normal') g.setAttribute(k, k === 'position' ? new T.BufferAttribute(pos, 3) : A.attributes[k]);
      for (const x of A.groups) g.addGroup(x.start, x.count, x.materialIndex);
      g.computeVertexNormals(); g.userData = Object.assign({}, A.userData, { key: sh.key }); return g;
    }

    // a shape (all primitives) as mirrored-z geometry with colour, decal rank and stipple attributes
    shapeGeo(ptr, paint, layer = 0, over = null) {
      const sh = over || this.shape(ptr, paint), key = sh.key + ':' + layer;
      if (this.geoCache.has(key)) return this.geoCache.get(key);
      let nv = 0;
      for (const p of sh.prims) if (p.pat !== 0) nv += p.tri.length / 3;
      if (!nv) { this.geoCache.set(key, null); return null; }
      const nocast = new Float32Array(nv), pos = new Float32Array(nv * 3), col = new Float32Array(nv * 3), rank = new Float32Array(nv), pat = new Float32Array(nv), lo = new Float32Array(nv * 3), one = new Float32Array(nv), spin = new Float32Array(nv), c2 = new Float32Array(nv * 2), f0 = new Float32Array(nv * 3), fn = new Float32Array(nv * 3), smat = new Uint8Array(nv);
      let v = 0, nSolid = 0;
      const order = sh.prims.filter(p => !seeThrough(p.pat)).concat(sh.prims.filter(p => seeThrough(p.pat)));
      for (const p of order) {
        if (p.pat === 0) continue;
        if (!seeThrough(p.pat)) nSolid += p.tri.length / 3;
        const c = lin(p.c), t = p.tri;
        for (let i = 0; i < t.length; i += 3, v++) {
          pos[v * 3] = t[i]; pos[v * 3 + 1] = t[i + 1]; pos[v * 3 + 2] = -t[i + 2];
          col[v * 3] = c[0]; col[v * 3 + 1] = c[1]; col[v * 3 + 2] = c[2]; rank[v] = (p.rank + layer) * RANKS + p.idx; pat[v] = p.pat; smat[v] = p.mat;
          if (p.lofs) { lo[v * 3] = p.lofs[i]; lo[v * 3 + 1] = p.lofs[i + 1]; lo[v * 3 + 2] = -p.lofs[i + 2]; }
          one[v] = p.one; spin[v] = p.across ? p.across[i / 3] : p.slope ? -1 : p.lamp || (p.glass ? 0.25 : 0); c2[v * 2] = p.cull2 & 0xFFFF; c2[v * 2 + 1] = p.cull2 >>> 16; nocast[v] = p.canopy || p.pat > 0xFFFF ? 1 : p.ribbon || seeThrough(p.pat) && p.plane && p.plane.n[1] > 0.85 ? 2 : LIT && p.lofs ? 3 : 0;   // (3: a line, a cable: thinner than a step of the whole track's map, only the near one takes it. 2: see-through, casts all the same: decided here, from the face's own plane, as the moving pieces' shadows decide it (DynBuf.fill); the normals three.js makes point the other way)
          if (p.f3 && p.one) { f0.set(p.f3[0], v * 3); fn.set(p.f3[1], v * 3); }
        }
      }
      if (!LIT) for (let i = 0; i < nv; i++) if (!nocast[i] && (lo[i * 3] || lo[i * 3 + 1] || lo[i * 3 + 2])) nocast[i] = 3;   // (the lines known in any light, as the windows are: see shape)
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('color', new T.BufferAttribute(col, 3));
      g.setAttribute('rank', new T.BufferAttribute(rank, 1)); g.setAttribute('pat', new T.BufferAttribute(pat, 1)); g.setAttribute('lofs', new T.BufferAttribute(lo, 3)); g.setAttribute('c2', new T.BufferAttribute(c2, 2)); g.setAttribute('f0', new T.BufferAttribute(f0, 3)); g.setAttribute('fn', new T.BufferAttribute(fn, 3));
      g.setAttribute('nocast', new T.BufferAttribute(nocast, 1)); g.setAttribute('spin', new T.BufferAttribute(spin, 1));
      g.setAttribute('smat', new T.BufferAttribute(smat, 1));   // (each face's game material: what a wheel stands on, for the kerb rumble (kerbProbe))
      // (only the parts there are: most pieces have no see-through face, and each was sent to be drawn three times, twice with
      // nothing in it and its settings changed each time: two draws in three of a race's picture)
      if (nSolid) g.addGroup(0, nSolid, 0); if (nv > nSolid) { if (!sh.fence) g.addGroup(nSolid, nv - nSolid, 2); g.addGroup(nSolid, nv - nSolid, 1); }   // (the edge fence hides nothing behind it: no depth of its own)
      g.computeVertexNormals();   // face normals (non-indexed); three.js's shadow lookup needs a normal
      v = 0; for (const p of order) { if (p.pat === 0) continue; const L = p.lean, N = g.attributes.normal.array; if (L) for (let i = 0; i < L.length; i += 3) { N[v * 3 + i] = L[i]; N[v * 3 + i + 1] = L[i + 1]; N[v * 3 + i + 2] = -L[i + 2]; } v += p.tri.length / 3; }   // (a banked road's: see leaning)
      g.userData.flat = sh.flat; g.userData.fence = sh.fence; g.userData.key = sh.key; g.userData.roofed = sh.prims.some(p => p.roof);
      { // (a see-through deck, a bridge's: along its length, no overlap with the next piece (two layers of it at the joint
        // flickered as a dark line across the road), as a tunnel's roof; x0, z0 the deck faces' extent across and along)
        let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
        for (const p of sh.prims) if (seeThrough(p.pat) && !p.ribbon && p.plane && p.plane.n[1] > 0.85) for (let k = 0; k < p.tri.length; k += 3) { x0 = Math.min(x0, p.tri[k]); x1 = Math.max(x1, p.tri[k]); z0 = Math.min(z0, p.tri[k + 2]); z1 = Math.max(z1, p.tri[k + 2]); }
        if (x1 > x0) g.userData.deck = [x1 - x0 > 900 ? 1 : 1.006, z1 - z0 > 900 ? 1 : 1.006];
      }
      if (g.userData.roofed) {   // (the roof's extent, in the geometry's own (mirrored) space: x0, z0, x1, z1, its lowest y)
        const b = [1e9, 1e9, -1e9, -1e9, 1e9];
        for (const p of sh.prims) if (p.roof) for (let k = 0; k < p.tri.length; k += 3) { b[0] = Math.min(b[0], p.tri[k]); b[2] = Math.max(b[2], p.tri[k]); b[1] = Math.min(b[1], -p.tri[k + 2]); b[3] = Math.max(b[3], -p.tri[k + 2]); b[4] = Math.min(b[4], p.tri[k + 1]); }
        g.userData.roofBox = b;
      } else if (this.shapeName(ptr) === 'tunn') { const z = sh.bb[5] / 1.006; g.userData.roofBox = [-110.3, -z, 110.3, z, sh.bb[4] + 6, 1]; }   // (the square tunnel, solid: the sun's maps shade it, and at dusk and night, when it was pitch black under them, its lamps light it (the 1: lamps only), from wall to wall and not the slopes outside: 120 to a side, less the reach roofsAt adds; its length without the overlap, so its pieces join)
      if (this.geoCache.size > 2000) this.geoCache.clear();
      this.geoCache.set(key, g);
      return g;
    }

    // per captured shape: three.js-space 3x4 transform (rotation part already mirrored)
    placeModern(f) {
      const R = f.R.elements, race = !!f.cam;   // f.R: camera rotation (column-major storage of a row matrix)
      // Rc[i][j]
      const Rc = (i, j) => R[j * 4 + i];
      for (const o of f.objs) {
        const C = o.C, Wm = new Array(12);
        // stunts world: p = Rc^T (C v + t) + cam ; in the menus the camera space is the world
        for (let i = 0; i < 3; i++) {
          for (let j = 0; j < 3; j++) Wm[i * 4 + j] = race ? Rc(0, i) * C[j] + Rc(1, i) * C[4 + j] + Rc(2, i) * C[8 + j] : C[i * 4 + j];
          Wm[i * 4 + 3] = race ? Rc(0, i) * C[3] + Rc(1, i) * C[7] + Rc(2, i) * C[11] + f.cam[i] : C[i * 4 + 3];
        }
        // mirror z: S W S
        Wm[2] = -Wm[2]; Wm[6] = -Wm[6]; Wm[8] = -Wm[8]; Wm[9] = -Wm[9]; Wm[11] = -Wm[11];
        o.Wm = Wm;
      }
    }

    // a horizon panorama on a cylinder fixed in the world round the camera, its bottom edge on the horizon,
    // ang radians high; mode: how the sky is see-through (0 the image's alpha, 1 a key colour, 2 fading out
    // towards the top, 3 the alpha of a pixel picture, smoothed into a clean outline); hazed like the distance
    // (lit: another picture of it for the light by the hour)
    horizonMesh(tex, ang, mode, key, hazeAmt, foot = 0.85, lit = null) {
      const R = 150000, h = R * Math.tan(ang);
      const mat = new T.ShaderMaterial({ extensions: { derivatives: true },
        transparent: true, depthTest: false, depthWrite: false, side: T.DoubleSide,
        uniforms: { map: { value: tex }, haze: { value: new T.Color() }, key: { value: new T.Vector3(...key) }, mode: { value: mode }, hazeAmt: { value: hazeAmt }, foot: { value: foot }, uvT: { value: new T.Vector2(tex.repeat.x, tex.offset.x) }, ...root.StuntsLight.U },
      });
      mat.addEventListener('dispose', () => { tex.dispose(); if (lit) lit.dispose(); });
      root.StuntsLight.use(LIT => { mat.needsUpdate = true; mat.uniforms.map.value = LIT && lit || tex;
        // (the texture's repeat and offset round the circle: a ShaderMaterial does not apply them itself)
        mat.vertexShader = 'uniform vec2 uvT; varying vec2 vUv; ' + (LIT ? 'varying vec3 vDir; ' : '') + 'void main() { ' + (LIT ? 'vDir = mat3( modelMatrix ) * position; ' : '') + 'vUv = vec2(uv.x * uvT.x + uvT.y, uv.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
        mat.fragmentShader = `uniform sampler2D map; uniform vec3 haze; uniform vec3 key; uniform float mode; uniform float hazeAmt; uniform float foot; varying vec2 vUv;${LIT ? ' varying vec3 vDir; uniform vec3 liGround;' + LIT.SKY + LIT.MATTE + (LIT.HILLSU || '') : ''}
void main() {
  if (${GAPVIZ ? 1 : 0} > 0) discard;
  vec4 t = texture2D(map, vUv);
  float w = fwidth(t.a) * 0.7 + 0.02;
  float a = mode < 0.5 ? t.a : mode < 1.5 ? smoothstep(0.08, 0.2, distance(t.rgb, key)) : mode < 2.5 ? 1.0 - smoothstep(0.45, 0.92, vUv.y) : smoothstep(0.5 - w, 0.5 + w, t.a);
${LIT ? '  if (a <= 0.0) { gl_FragColor = vec4(0.0); return; }   // (the sky between and over them: nothing to work out)\n' + LIT.HILLS : ''}  gl_FragColor = vec4(mix(t.rgb, haze, hazeAmt + (foot - hazeAmt) * (1.0 - smoothstep(0.0, 0.2, vUv.y))), a);   // hazier at its foot (as the land there)
}`; }, mat);
      const geo = new T.CylinderGeometry(R, R, h, 256, 1, true).translate(0, h / 2, 0);
      const m = new T.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = 1;
      this.domeScene.add(m);
      return m;
    }

    // The original horizon, from the four sprites load_skybox located (skyboxes: far pointers to SHAPE2Ds)
    // laid side by side as skybox_op_helper2 does (x 0, 320, 512, 832: 1024 columns, a full turn, bottom
    // edges on the horizon), the sky see-through. Rebuilt when the scenery changes.
    horizonNative() {
      const S = this.S, m = this.mem, sp = [];
      for (let k = 0; k < 4; k++) {
        const off = this.rw(S.skyboxes + k * 4), seg = this.rw(S.skyboxes + k * 4 + 2), a = ((seg << 4) + off) & 0xFFFFF;
        sp.push({ a, w: m[a] | (m[a + 1] << 8), h: m[a + 2] | (m[a + 3] << 8) });
      }
      const key = sp.map(q => q.a + ':' + q.w + 'x' + q.h).join(' ');
      if (key === this.natKey) return this.natMesh;
      // (the game rewriting its skybox pointers, caught half-way: the skyline there is stays; else it would
      // flash away for a frame and be built again)
      if (this.natMesh && (sp.some(q => !q.a || !q.w || q.h > 64) || sp.reduce((t, q) => t + q.w, 0) !== 1024)) return this.natMesh;
      this.natKey = key;
      if (this.natMesh) { this.domeScene.remove(this.natMesh); this.natMesh.geometry.dispose(); this.natMesh.material.dispose(); this.natMesh = null; }
      if (sp.some(q => !q.a || !q.w || q.h > 64) || sp.reduce((t, q) => t + q.w, 0) !== 1024) { this.natIdx = null; return null; }
      const H = Math.max(...sp.map(q => q.h)), idx = new Int16Array(1024 * H).fill(-1);
      let x0 = 0;
      for (const q of sp) { for (let y = 0; y < q.h; y++) for (let x = 0; x < q.w; x++) idx[(H - q.h + y) * 1024 + x0 + x] = m[q.a + 16 + y * q.w + x]; x0 += q.w; }
      // (the first picture's last column is spoilt in the game's files, half black in the mountains: a dark pole on the skyline. As the one before it)
      const whole = idx.slice(); for (let y = 0; y < H; y++) idx[y * 1024 + sp[0].w - 1] = idx[y * 1024 + sp[0].w - 2];
      // sky: from the top of each column down, the picture's top-row colours and other bright sky blues; and from there on to every side:
      // under a rock tower's overhang and between a city's towers the original's cyan stayed, and glowed there at night
      const pal = this.pal, sky = new Uint8Array(256);
      const cnt = new Uint16Array(256);   // (the commonest colour at the tops of the sprites: their own sky)
      for (let x = 0; x < 1024; x++) for (let y = 0; y < H; y++) if (idx[y * 1024 + x] >= 0) { cnt[idx[y * 1024 + x]]++; break; }
      let top = 0; for (let i = 1; i < 256; i++) if (cnt[i] > cnt[top]) top = i;
      sky[top] = 1; sky[this.rw(S.skybox_sky_color) & 255] = 1;
      for (let i = 0; i < 256; i++) { const r = pal[i * 3] / 63, g = pal[i * 3 + 1] / 63, b = pal[i * 3 + 2] / 63; if (b >= g * 0.95 && b > r + 0.12 && (r + g + b) / 3 > 0.45) sky[i] = 1; }
      const skyM = this.natSky = new Uint8Array(1024 * H), open = [], air = i => idx[i] < 0 || !!sky[idx[i]];
      for (let x = 0; x < 1024; x++) for (let i = x; i < 1024 * H && air(i); i += 1024) { skyM[i] = 1; open.push(i); }
      while (open.length) { const i = open.pop(), x = i & 1023; for (const j of [i - 1024, i + 1024, i - x + (x + 1 & 1023), i - x + (x + 1023 & 1023)]) if (j >= 0 && j < 1024 * H && !skyM[j] && air(j)) { skyM[j] = 1; open.push(j); } }
      // (for the light by the hour: what the original blended into its bright sky, the pale haze along a far plateau's top and the odd dot of
      // sky colour on a tower's edge, in the colour of the land beside it: at night they stood out, white. Up to four dots in from the sky.
      // Not a colour that is the land's own: pale on snow or in a town, blue-green on a town's hills)
      const lit = idx.slice(), odd = new Uint8Array(256), near = i => { const x = i & 1023; return [i + 1024, i - x + (x + 1 & 1023), i - x + (x + 1023 & 1023), i - 1024].filter(j => j >= 0 && j < 1024 * H); };
      { const kind = i => { const r = pal[i * 3], g = pal[i * 3 + 1], b = pal[i * 3 + 2]; return Math.min(g, b) > r + 6 ? 2 : r * 0.3 + g * 0.59 + b * 0.11 > 33 && Math.max(r, g, b) - Math.min(r, g, b) < 17 ? 1 : 0; }, n = [0, 0, 0];
        for (let i = 0; i < idx.length; i++) if (!skyM[i]) n[kind(idx[i])]++;
        for (let i = 0; i < 256; i++) { const k = kind(i); odd[i] = k && n[k] < (n[0] + n[1] + n[2]) * 0.05 ? 1 : 0; } }
      const deep = new Uint8Array(1024 * H), rim = []; for (let i = 0; i < idx.length; i++) if (!skyM[i] && odd[idx[i]] && near(i).some(j => skyM[j])) { deep[i] = 1; rim.push(i); }
      for (let k = 0; k < rim.length; k++) if (deep[rim[k]] < 4) for (const j of near(rim[k])) if (!skyM[j] && !deep[j] && odd[idx[j]]) { deep[j] = deep[rim[k]] + 1; rim.push(j); }
      for (let on = true; on;) {   // (from the inside out, the land below first; what touches no land at all is sky)
        on = false; const now = []; for (const i of rim) if (deep[i]) { const j = near(i).find(j => !skyM[j] && !deep[j]); if (j != null) { lit[i] = lit[j]; now.push(i); } }
        for (const i of now) { deep[i] = 0; on = true; }
      }
      for (const i of rim) if (deep[i]) lit[i] = -1;
      const dots = v => {
        const d = new Uint8Array(1024 * H * 4);
        for (let x = 0; x < 1024; x++) { let c = -1; for (let y = H - 1; y >= 0 && c < 0; y--) if (!skyM[y * 1024 + x]) c = v[y * 1024 + x];
          for (let y = H - 1; y >= 0; y--) { const i = y * 1024 + x, o = ((H - 1 - y) * 1024 + x) * 4, sky = skyM[i] || v[i] < 0; if (!sky) c = v[i];   // (sky pixels take the colour below: no dark fringe)
            if (c >= 0) { d[o] = pal[c * 3] * 255 / 63; d[o + 1] = pal[c * 3 + 1] * 255 / 63; d[o + 2] = pal[c * 3 + 2] * 255 / 63; } d[o + 3] = sky ? 0 : 255; } }
        return d;
      };
      this.natIdx = whole; this.natH = H;
      if (this.stripTex) this.stripTex.dispose();
      // the strip's texture: the sprites as they are (sky see-through), one texel per sprite pixel, drawn
      // sharp; ?smoothsky enlarges them 8 times with Scale2x first (smooth diagonals, the same colours)
      let val = new Int16Array(1024 * H), w = 1024, h = H;
      for (let i = 0; i < val.length; i++) val[i] = skyM[i] ? -1 : idx[i];
      const passes = !/[?&]smoothsky/.test(root.location.search) ? 0 : this.r.capabilities.maxTextureSize >= 8192 ? 3 : 2;
      for (let p = 0; p < passes; p++) { val = scale2x(val, w, h); w *= 2; h *= 2; }
      const big = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const c = val[y * w + x], o = ((h - 1 - y) * w + x) * 4;
        if (c >= 0) { big[o] = pal[c * 3] * 255 / 63; big[o + 1] = pal[c * 3 + 1] * 255 / 63; big[o + 2] = pal[c * 3 + 2] * 255 / 63; big[o + 3] = 255; }
      }
      this.stripTex = new T.DataTexture(big, w, h, T.RGBAFormat); this.stripTex.wrapS = T.RepeatWrapping; this.stripTex.needsUpdate = true;   // (nearest: crisp)
      // on the cylinder: the pixels enlarged 4 times (sharp), then filtered with mipmaps: no crawling or
      // shimmer as the view turns; the panorama goes round SKY_WRAPS times (its pixels about 0.7 times the
      // original's size on screen, rows ROW_ASPECT times as tall as columns, as the original's 4:3 pixels)
      const large = d => {
      const U = 4, W4 = 1024 * U, H4 = H * U, d4 = new Uint8Array(W4 * H4 * 4);
      for (let y = 0; y < H4; y++) { const sy = (y / U) | 0; for (let x = 0; x < W4; x++) { const so = (sy * 1024 + ((x / U) | 0)) * 4, o = (y * W4 + x) * 4; d4[o] = d[so]; d4[o + 1] = d[so + 1]; d4[o + 2] = d[so + 2]; d4[o + 3] = d[so + 3]; } }
      const t4 = new T.DataTexture(d4, W4, H4, T.RGBAFormat);
      t4.wrapS = T.RepeatWrapping; t4.magFilter = T.LinearFilter; t4.minFilter = T.LinearMipmapLinearFilter; t4.generateMipmaps = true;
      t4.anisotropy = this.r.capabilities.getMaxAnisotropy(); t4.repeat.x = SKY_WRAPS * SKY_NARROW; t4.offset.x = HD_OFFSET;   // (narrower than its rows' proportion: SKY_NARROW) t4.needsUpdate = true;
      t4.needsUpdate = true; return t4; };
      this.natMesh = this.horizonMesh(large(dots(idx)), H / (1024 * SKY_WRAPS) * 2 * Math.PI * ROW_ASPECT, 3, [0, 0, 0], 0.32, undefined, large(dots(lit)));
      return this.natMesh;
    }

    // A high-resolution 360° horizon for a scenery, if horizons/<name>_hd.(webp|jpg|png) exists (see
    // horizons/README.md): a cylinder fixed in the world around the camera, its bottom edge on the horizon.
    // An image with the original's proportions wraps once with the original's row/column angles; a taller
    // one (a reimagined panorama) keeps square pixels and repeats round the circle as often as keeps it about
    // HD_SCALE times the original's height. A plain sky (the colour of its top row, covering much of the image) is see-through; a
    // photographic sky fades into the sky dome towards the top.
    horizonHD(scen) {
      const name = SCENERY[scen];
      if (!name || !HD_SKY) return null;   // (off unless ?hdsky: the panoramas are made from the game's files, so never on the site)
      if (this.hd.has(name)) return this.hd.get(name);
      this.hd.set(name, null);
      const img = new Image(), exts = ['webp', 'jpg', 'png'];
      img.onerror = () => { if (exts.length) img.src = 'horizons/' + name + '_hd.' + exts.shift(); };
      img.onload = () => {
        const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
        const g = c.getContext('2d'); g.drawImage(img, 0, 0);
        const all = g.getImageData(0, 0, img.width, img.height).data, n = all.length / 4;
        const key = [0, 0, 0]; for (let i = 0; i < img.width; i++) for (let k = 0; k < 3; k++) key[k] += all[i * 4 + k] / 255 / img.width;
        let alpha = false, near = 0;
        for (let i = 0; i < n; i += 7) {
          if (all[i * 4 + 3] < 250) alpha = true;
          if (Math.hypot(all[i * 4] / 255 - key[0], all[i * 4 + 1] / 255 - key[1], all[i * 4 + 2] / 255 - key[2]) < 0.12) near++;
        }
        const keyed = near / (n / 7) > 0.15;
        const tex = new T.CanvasTexture(c); tex.wrapS = T.RepeatWrapping; tex.anisotropy = this.r.capabilities.getMaxAnisotropy();
        const ratio = img.height / img.width, R = 150000;
        let ang, reps = 1;
        if (ratio < 0.06) {
          // the original's proportions: rows ROW_ASPECT times the angle of columns (the race projection's 230
          // vs 155 pixels per radian); the _x8 files already carry 1.2 of that (4:3 display pixels)
          const baked = ratio > NATIVE_H[scen] / 1024 * 1.1;
          ang = ratio * 2 * Math.PI * (baked ? ROW_ASPECT / 1.2 : ROW_ASPECT);
          tex.offset.x = HD_OFFSET;
        } else {
          reps = Math.max(1, Math.round(ratio * 2 * Math.PI / (Math.max(NATIVE_H[scen], 30) / 155 * HD_SCALE)));
          ang = ratio * 2 * Math.PI / reps;
        }
        tex.repeat.x = reps;
        this.hd.set(name, this.horizonMesh(tex, ang, alpha ? 0 : keyed ? 1 : 2, key, ratio < 0.06 ? 0.32 : 0.14));
      };
      img.src = 'horizons/' + name + '_hd.' + exts.shift();
      return null;
    }

    // Clouds. The game places each one at a fixed depth (15000) and height in front of its camera, levelled
    // (its pitch undone), turned to face along the camera's heading, and sideways at 15000 * sin(h - yaw),
    // h being the cloud's own fixed heading: so h = yaw + asin(x / depth), exactly, from any game camera
    // (chase, TV, helicopter, in-car). Each cloud seen is remembered at that heading, height and depth and
    // drawn there round the viewer every frame, facing it: fixed in the world, no drift, no size or twist
    // changes, and none popping in at the edges of a wider or trailing view.
    cloudSky(seen, cur) {
      const reg = this.cloudReg || (this.cloudReg = []);
      const now = performance.now();
      const dAng = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
      // (the camera's whole turn undone, its roll and pitch as well as its heading: the in-car camera leans and pitches
      // with the car, and undoing its pitch alone put clouds at wrong heights and headings as the car rolled on a bank or
      // went over a jump: they drifted on their own, and some were taken for new clouds and drawn again beside themselves)
      // (R's rows are the camera's axes in the world: camera space C = R w, so w = R^T C; then turned to its heading)
      const e = cur.R.elements, row = r => [e[r], e[r + 4], e[r + 8]], R0 = row(0), R1 = row(1), R2 = row(2);
      const yaw = Math.atan2(R2[0], R2[2]), cy = Math.cos(yaw), sy = Math.sin(yaw);
      const level = (X, Y, Z) => { const wx = X * R0[0] + Y * R1[0] + Z * R2[0], wy = X * R0[1] + Y * R1[1] + Z * R2[1], wz = X * R0[2] + Y * R1[2] + Z * R2[2];
        return [wx * cy - wz * sy, wy, wx * sy + wz * cy]; };
      const unlevel = (hx, hy, hz) => { const wx = hx * cy + hz * sy, wz = -hx * sy + hz * cy;
        return [R0[0] * wx + R0[1] * hy + R0[2] * wz, R1[0] * wx + R1[1] * hy + R1[2] * wz, R2[0] * wx + R2[1] * hy + R2[2] * wz]; };
      for (const o of seen) {
        const [X, Yl, Zl] = level(o.C[3], o.C[7], o.C[11]);   // camera space, levelled: sideways, up, ahead
        if (Zl < 1000) continue;
        const az = Math.PI - (yaw + Math.asin(Math.max(-1, Math.min(1, X / Zl))));   // three.js heading (stunts z mirrored)
        let c = null, bd = 0.05;
        for (const r of reg) if (r.ptr === o.ptr) { const d = Math.abs(dAng(az, r.az)); if (d < bd) { bd = d; c = r; } }
        if (!c) reg.push(c = { ptr: o.ptr, paint: o.paint, az, d: Zl, y: Yl, at: now });
        else { c.az += dAng(az, c.az) * 0.2; c.d += (Zl - c.d) * 0.2; c.y += (Yl - c.y) * 0.2; c.paint = o.paint; c.at = now; }   // (integer noise only)
      }
      // (one remembered where the game would draw it now, well inside its view, and not drawn there for half a second:
      // a stray copy, or the clouds moved: dropped. A cloud a camera saw slightly off its remembered heading (a camera
      // change, the in-car view leaning on a banked road) was added again beside the first, and they built up)
      // (how far to the side and how high the game draws clouds: learnt from the ones it draws; 'well inside' is within
      // 80% of the furthest to the side, and level with one drawn this frame, as all of a track's clouds are equally high)
      const vy = [];
      for (const o of seen) { const X = o.C[3], Y = o.C[7], Z = o.C[11]; if (Z > 1000) { this.cloudX = Math.max(this.cloudX || 0, Math.abs(X / Z)); vy.push(Y / Z); } }
      if (vy.length && this.cloudX > 0.2) for (let i = reg.length - 1; i >= 0; i--) {
        const c = reg[i], a = Math.PI - c.az - yaw;   // (the game's sideways angle for it: X = depth * sin a, at its depth)
        if (Math.cos(a) < 0.5 || now - c.at < 500) continue;
        const [X, Y, Z] = unlevel(c.d * Math.sin(a), c.y, c.d * Math.cos(a));   // (where in the camera's view it would be)
        if (Z > 1000 && Math.abs(X / Z) < 0.8 * this.cloudX && vy.some(v => Math.abs(v - Y / Z) < 0.05)) reg.splice(i, 1);
      }
      const p = this.camPos;
      return reg.map(c => {
        const s = Math.sin(c.az), k = Math.cos(c.az);   // facing the viewer: rotY(az + pi)
        return { ptr: c.ptr, paint: c.paint, flags: 3, fixed: true, mask: [~0, ~0, ~0, ~0, ~0, ~0, ~0, ~0],
          Wm: [-k, 0, -s, p.x + s * c.d, 0, 1, 0, p.y + c.y, s, 0, -k, p.z + k * c.d] };
      });
    }

    // The game places a car only while it is in its own (4:3) view: the opponent beside or behind the player
    // would vanish in a wider or trailing view. When there is an opponent (gameconfig.game_opponenttype) and
    // the frame has none near where its state says it is (state.opponentstate: car_posWorld1 / 64, yaw in
    // car_rotate), it is added at that place, upright, in its paint (gameconfig.game_opponentmaterial).
    addOpponent(f) {
      if (!f.cam) return;
      const m = this.mem, D = this.D << 4, cfg = this.S.gameconfig;
      if (!m[D + cfg + 6]) return;
      const hi = this.rw(this.S.trkObjectList + 3 * 14 + 4), lo = this.rw(this.S.trkObjectList + 3 * 14 + 6);
      if (!hi) return;
      const st = this.S.state + this.O.gs(0x222), rl = o => { const a = D + ((st + o) & 0xFFFF); return m[a] | (m[a + 1] << 8) | (m[a + 2] << 16) | (m[a + 3] << 24); };
      const x = rl(0) / 64, y = rl(4) / 64, z = -rl(8) / 64;
      for (const o of f.objs) if ((o.ptr === hi || o.ptr === lo) && Math.hypot(o.Wm[3] - x, o.Wm[11] - z) < 300) return;
      const yaw = this.s16(this.rw(st + 24)) * 2 * Math.PI / 1024, c = Math.cos(yaw), s = Math.sin(yaw);
      f.objs.push({ ptr: hi, paint: m[D + cfg + 11], flags: 0, mask: new Int32Array(8).fill(-1), wp: [x, y, -z], pos: new T.Vector3(), Wm: [c, 0, s, x, 0, 1, 0, y, -s, 0, c, z] });
    }

    // A car stands on its wheels. The game keeps its origin some 6 units and the road's own offset over the road, and that
    // offset is not one number: 2 on the flat at the start, 2.8 after a landing, -2 to 4 on hills and banks, where its road is
    // a plane and the drawn one is made of faces. Lowered by a constant, as it was (7.35), a car hung 0.65 to 1.5 units over the
    // road, a dozen pixels on a big screen. So, for each picture, where the drawn car is then: a ray down through each wheel to
    // the drawn road (roadUnder); the body goes down and leans with them, each wheel the rest of its own way, as on its spring.
    // What the game knows of each wheel is kept with its frame (f.st, wheelState) and eased with the car: its spring's travel
    // (car_rc2, in 1/64 units: out, up to 6 units in the air) and whether it touches the ground (car_surfaceWhl, 0: no). It was read from the car's
    // shape as the game had it by then, a frame and a half further on: the wheels hung through the road before a jump.
    // o.raw: the car's place as the game has it, o.wy: each wheel's way up from its place in the shape.
    sinkCars(f) {
      if (!f.cam) return;
      for (const i of [2, 3]) {
        const ptrs = [4, 6].map(k => this.rw(this.S.trkObjectList + i * 14 + k)), ws = this.wheelState(i);
        for (const o of f.objs) if (ptrs.includes(o.ptr)) { o.raw = o.Wm; o.ci = i; o.ws = ws; o.rest = this.wheelRest(ptrs[0], o.paint); o.Wm = this.onRoad(o, o.raw, ws.out, ws.on); }
        (f.ws || (f.ws = []))[i - 2] = ws;
      }
    }

    wheelState(ci) {
      const st = this.S.state + 0x152 + (ci - 2) * this.O.car, K = [0, 1, 2, 3], surf = K.map(k => this.mem[(this.D << 4) + ((st + this.O.cs(0xC2) + k) & 0xFFFF)]);
      return { out: K.map(k => this.s16(this.rw(st + this.O.cs(0x54) + k * 2)) / 64), surf, on: surf.map(s => s ? 1 : 0) };
    }

    // a car's wheels at rest, from its full shape: each one's middle and lowest point (shape space), the lowest of all,
    // and how far up one may go: not above the body's underside. ends: the body's low corners, front and back (each the two sides')
    wheelRest(ptr, paint) {
      const sh = this.shape(ptr, paint);
      if (sh.wheelRest !== undefined) return sh.wheelRest;
      const w = [];
      for (const p of sh.prims) if (p.wheel && p.wheelAt != null && p.wheelCtr) { let lo = Infinity; for (let i = 1; i < p.tri.length; i += 3) lo = Math.min(lo, p.tri[i]); w[p.wheelAt] = [p.wheelCtr[0], lo, p.wheelCtr[2]]; }
      // (one the shape doesn't draw, the Jaguar's rear ones behind its body: from its points alone, its middle and radius; its rear
      // two the other way round, left first, where the game's own wheels are left, right, right, left)
      if (sh.atRest) for (let k = 0; k < 4; k++) if (!w[k]) { const j = k > 1 && sh.atRest[36] < 0 ? 5 - k : k, v = i => sh.atRest.slice((j * 6 + i) * 3, (j * 6 + i) * 3 + 3), a = v(0), b = v(1), c = v(3); w[k] = [(a[0] + c[0]) / 2, a[1] - dist(a, b) * 0.985, a[2]]; }
      const lo = Math.min(...w.filter(Boolean).map(v => v[1])); let body = 0; for (const p of sh.prims) if (!p.wheel) for (let i = 1; i < p.tri.length; i += 3) body = Math.min(body, p.tri[i]);
      return sh.wheelRest = sh.atRest && w.filter(Boolean).length === 4 ? { w, lo, max: Math.min(body - 0.3, Math.max(...w.map(v => v[1])) + 1), ends: [1, -1].map(e => [1, -1].map(d => { let b = null, m = -Infinity; for (const p of sh.prims) if (!p.wheel) for (let i = 0; i < p.tri.length; i += 3) { const n = e * p.tri[i + 2] + 0.3 * d * p.tri[i] - 1.5 * p.tri[i + 1]; if (n > m) { m = n; b = p.tri.slice(i, i + 3); } } return b; })) } : { lo: isFinite(lo) ? lo : 0 };   // (its wheels as the game last moved them: lowered whole, as before)
    }

    // the car's place (rows of a 3x4) set on the road from the game's own, M; out, on: its wheels then (see sinkCars)
    onRoad(o, M, out, on, now) {
      const R = o.rest, W = M.slice(), up = [M[1], M[5], M[9]];
      if (!R.w) { for (let k = 0; k < 3; k++) W[k * 4 + 3] -= up[k] * (CAR_Y + R.lo); o.wy = null; return W; }
      const c = R.w.map((w, k) => {
        const h = WHEEL_Y + out[k], g = this.roadUnder([0, 4, 8].map(r => M[r] * w[0] - M[r + 1] * h - M[r + 2] * w[2] + M[r + 3]), up);
        if (g == null) return ROAD_Y;
        // (further off than the game's road ever is, a wheel it has touching isn't: over the first of a bank, whose faces its plane
        // is well over. Let go little by little, as by one in the air: no jump as it touches or leaves)
        const t = g > 4.5 ? Math.min(1, (g - 4.5) / 6) : g < -8 ? Math.min(1, (-8 - g) / 4) : 0;
        return on[k] * (t ? (g > 0 ? 4.5 : -8) * (1 - t) + ROAD_Y * t : g) + (1 - on[k]) * Math.min(g, ROAD_Y);
      });
      // (the body: down by what its wheels are on the whole, tilted with them front to back and side to side, the rest each wheel's own)
      const w = R.w; let tz = (c[0] + c[1] - c[2] - c[3]) / (w[0][2] + w[1][2] - w[2][2] - w[3][2] || 1), tx = (c[1] + c[2] - c[0] - c[3]) / (w[1][0] + w[2][0] - w[0][0] - w[3][0] || 1);   // (|| 1: an add-on car with its wheels in one line)
      let mid = (c[0] + c[1] + c[2] + c[3]) / 4 - tz * (w[0][2] + w[1][2] + w[2][2] + w[3][2]) / 4; const up_ = () => w.map((v, k) => mid + tx * v[0] + tz * v[2] - c[k] - out[k] + R.lo - v[1]);
      // (its nose or tail not in the road, where that rises beyond the wheels: a low, long car slewed round in a pipe, or as a ramp begins, dipped its
      // front wing in it. That end up, about the wheels at the other)
      R.ends.forEach((E, i) => { const zw = i ? (w[0][2] + w[1][2]) / 2 : (w[2][2] + w[3][2]) / 2; for (const v of E) {
        const g = this.roadUnder([0, 4, 8].map(r => M[r] * v[0] + M[r + 1] * v[1] - M[r + 2] * v[2] + M[r + 3]), up), d = g == null ? 0 : Math.min(6, WHEEL_Y + R.lo + mid + tx * v[0] + tz * v[2] - g) / (v[2] - zw);
        if (g != null && d * (v[2] - zw) > 0) { tz -= d; mid += d * zw; } } });
      mid -= Math.max(0, Math.max(...up_().map((y, k) => y + w[k][1])) - R.max);   // (never so low that the body goes into the road: a hard landing pushes the wheels up past where the shape has room for them)
      // (the body follows its wheels a little late: the road under a wheel can step from one picture to the next, the edge of a bank or a
      // ramp, and with the camera steady on the car's own path the whole car hopped on the screen; the wheels stay on the road)
      if (now != null) { const Q = this.bodyS || (this.bodyS = new Map()), q = Q.get(o.ci), dt = q ? (now - q.t) / 1000 : 0; if (q && dt < 0.2 && dt >= 0 && Math.hypot(M[3] - q.p[0], M[7] - q.p[1], M[11] - q.p[2]) < 500) { const e = 1 - Math.exp(-dt / BODY_LAG); mid = q.v[0] + (mid - q.v[0]) * e; tz = q.v[1] + (tz - q.v[1]) * e; tx = q.v[2] + (tx - q.v[2]) * e; } Q.set(o.ci, { t: now, p: [M[3], M[7], M[11]], v: [mid, tz, tx] }); }
      const wy = up_();
      const X = new T.Vector3(M[0] - up[0] * tx, M[4] - up[1] * tx, M[8] - up[2] * tx), Z = new T.Vector3(M[2] + up[0] * tz, M[6] + up[1] * tz, M[10] + up[2] * tz).normalize(), Y = Z.clone().cross(X).normalize(); X.crossVectors(Y, Z);
      for (let k = 0; k < 3; k++) { W[k * 4] = X.getComponent(k); W[k * 4 + 1] = Y.getComponent(k); W[k * 4 + 2] = Z.getComponent(k); W[k * 4 + 3] -= up[k] * (WHEEL_Y + R.lo + mid); }
      o.wy = wy; return W;
    }

    // (a track piece's faces in the world, corner after corner; worked out once a piece)
    facesOf(e) {
      if (e.road) return e.road;
      const g = e.im.geometry, a = g.attributes.position, v = new T.Vector3(), P = new Float32Array(a.count * 3), pat = g.attributes.pat; let n = 0;
      for (let i = 0; i + 2 < a.count; i += 3) { if (pat && pat.getX(i) < 0.5) continue; for (let k = 0; k < 3; k++, n += 3) v.fromBufferAttribute(a, i + k).applyMatrix4(e.m).toArray(P, n); }
      return e.road = P.subarray(0, n);
    }

    // A crashed car on its nose or its back says little of which way it heads, and the chase camera, put behind it, could stand in the
    // very ramp it had hit: nothing but the inside of it to see. Then the camera goes round the car, the least way to where most of
    // the car shows (0: it does from where it is). p: the car, yaw, dist, h: the camera from it
    wayRound(p, yaw, dist, h, was) {
      const near = []; for (const list of this.wkey.values()) for (const e of list) if (!e.lo && Math.abs(e.x - p.x) < 1400 && Math.abs(-e.z - p.z) < 1400) near.push(this.facesOf(e));
      const E = dist + 60, tris = []; for (const P of near) for (let i = 0; i < P.length; i += 9) { let on = true; for (let k = 0; k < 3 && on; k++) { const c = k ? k > 1 ? p.z : p.y : p.x; on = Math.min(P[i + k], P[i + 3 + k], P[i + 6 + k]) < c + E && Math.max(P[i + k], P[i + 3 + k], P[i + 6 + k]) > c - E; } if (on) tris.push(P, i); }
      const hit = (ax, ay, az, dx, dy, dz) => { for (let t = 0; t < tris.length; t += 2) { const P = tris[t], i = tris[t + 1], bx = P[i + 3] - P[i], by = P[i + 4] - P[i + 1], bz = P[i + 5] - P[i + 2], cx = P[i + 6] - P[i], cy = P[i + 7] - P[i + 1], cz = P[i + 8] - P[i + 2];
        const qx = dy * cz - dz * cy, qy = dz * cx - dx * cz, qz = dx * cy - dy * cx, det = bx * qx + by * qy + bz * qz; if (Math.abs(det) < 1e-6) continue;
        const sx = ax - P[i], sy = ay - P[i + 1], sz = az - P[i + 2], u = (sx * qx + sy * qy + sz * qz) / det; if (u < 0 || u > 1) continue;
        const rx = sy * bz - sz * by, ry = sz * bx - sx * bz, rz = sx * by - sy * bx, v = (dx * rx + dy * ry + dz * rz) / det; if (v < 0 || u + v > 1) continue;
        const s = (cx * rx + cy * ry + cz * rz) / det; if (s > 0 && s < 1) return true; } return false; };
      const seen = a => { const X = Math.sin(yaw + a), Z = Math.cos(yaw + a), cx = p.x + X * dist, cy = p.y + h, cz = p.z + Z * dist; let n = 0;
        for (const [s, y] of [[0, 30], [0, 55], [-24, 20], [24, 20], [0, 8]]) { const tx = p.x + Z * s + X * 22, ty = p.y + y, tz = p.z - X * s + Z * 22; if (!hit(cx, cy, cz, tx - cx, ty - cy, tz - cz)) n++; } return n; };   // (to a little before the car: what it leans on is not in the way)
      if (seen(was) > 1) return was;
      let to = 0, top = 0; for (const a of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, 3.1]) { const n = seen(a); if (n > top) { top = n; to = a; } }
      return to;
    }

    // The track pieces' and the land's faces near point p; kept till it has moved on 60 units, for the cars and the camera
    facesBy(p) {
      const N = this.roadNear || (this.roadNear = []);
      let L = N.find(q => q.ver === this.worldVer && Math.max(Math.abs(q.x - p[0]), Math.abs(q.y - p[1]), Math.abs(q.z - p[2])) < 60);
      if (!L) {
        const E = 160, [x, y, z] = p, t = []; if (N.length > 5) N.shift(); N.push(L = { ver: this.worldVer, x, y, z, t });
        for (const [ptr, list] of this.wkey) {
          if (this.isScenery(ptr)) continue;
          for (const e of list) {
            if (e.lo || Math.abs(e.x - x) > 1200 || Math.abs(-e.z - z) > 1200) continue;   // (its z the game's, the other way)
            const P = this.facesOf(e), far = (i, c) => Math.min(P[i], P[i + 3], P[i + 6]) > c + E || Math.max(P[i], P[i + 3], P[i + 6]) < c - E;
            for (let i = 0; i < P.length; i += 9) if (!far(i, x) && !far(i + 1, y) && !far(i + 2, z)) {
              const A = [P[i], P[i + 1], P[i + 2]], b = [P[i + 3] - A[0], P[i + 4] - A[1], P[i + 5] - A[2]], c = [P[i + 6] - A[0], P[i + 7] - A[1], P[i + 8] - A[2]], n = [b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0]], l = Math.hypot(...n);
              if (l > 1e-3) t.push({ A, b, c, n: n.map(v => v / l), l });
            }
          }
        }
      }
      return L;
    }

    // The height at c of the road that leads there from the car at p, followed step by step: not that of a bridge over it, nor of
    // one it has jumped off. Where it ends before c, its height at that edge (a car landed on a ramp after a gap, the camera still over
    // the gap: it is up by the time it comes to the edge, no hop there). null: no road under the car
    roadBack(p, c) {
      const E = Math.hypot(c.x - p.x, c.z - p.z) + 80; let L = this.backNear;
      if (!L || L.ver !== this.worldVer || L.E < E - 20 || Math.max(Math.abs(L.x - p.x), Math.abs(L.y - p.y), Math.abs(L.z - p.z)) > 60) {
        L = this.backNear = { ver: this.worldVer, x: p.x, y: p.y, z: p.z, E, t: [] }; const c0 = [p.x, p.y, p.z];
        for (const [ptr, list] of this.wkey) { if (this.isScenery(ptr)) continue; for (const e of list) {
          if (e.lo || Math.abs(e.x - p.x) > 1200 + E || Math.abs(-e.z - p.z) > 1200 + E) continue;
          const P = this.facesOf(e);
          for (let i = 0; i < P.length; i += 9) { let on = true; for (let k = 0; k < 3 && on; k++) on = Math.min(P[i + k], P[i + 3 + k], P[i + 6 + k]) < c0[k] + E + 60 && Math.max(P[i + k], P[i + 3 + k], P[i + 6 + k]) > c0[k] - E - 60 - (k === 1 ? 600 : 0); if (!on) continue;
            const bx = P[i + 3] - P[i], by = P[i + 4] - P[i + 1], bz = P[i + 5] - P[i + 2], cx = P[i + 6] - P[i], cy = P[i + 7] - P[i + 1], cz = P[i + 8] - P[i + 2], d = bx * cz - bz * cx;
            if (Math.abs(d) > 0.6 * Math.hypot(by * cz - bz * cy, d, bx * cy - by * cx)) L.t.push([P[i], P[i + 1], P[i + 2], bx, by, bz, cx, cy, cz, d, Math.min(0, bx, cx) + P[i], Math.max(0, bx, cx) + P[i], Math.min(0, bz, cz) + P[i + 2], Math.max(0, bz, cz) + P[i + 2]]); }   // (what can be driven on)
        } }
      }
      const x0 = Math.min(p.x, c.x) - 1, x1 = Math.max(p.x, c.x) + 1, z0 = Math.min(p.z, c.z) - 1, z1 = Math.max(p.z, c.z) + 1, t = L.t.filter(q => q[10] < x1 && q[11] > x0 && q[12] < z1 && q[13] > z0);
      const over = (k, lo, hi) => { const x = p.x + (c.x - p.x) * k, z = p.z + (c.z - p.z) * k; let g = lo <= 0 && hi >= 0 ? 0 : null; for (const [ax, ay, az, bx, by, bz, cx, cy, cz, d] of t) { const u = ((x - ax) * cz - (z - az) * cx) / d, v = (bx * (z - az) - bz * (x - ax)) / d; if (u < -0.01 || v < -0.01 || u + v > 1.01) continue; const y = ay + by * u + cy * v; if (y >= lo && y <= hi && (g == null || y > g)) g = y; } return g; };
      let g = over(0, 0, p.y + 24); if (g == null) return null;   // (what is under the car, in the air as well: no hop of the camera as it lands)
      const n = Math.max(1, Math.ceil(Math.hypot(c.x - p.x, c.z - p.z) / 25)); let last = 0;
      for (let i = 1; i <= n; i++) { const y = over(i / n, g - 25, g + 25); if (y != null) { g = y; last = i; } }
      if (last < n) for (let a = last / n, b = (last + 1) / n, i = 0; i < 5; i++) { const m = (a + b) / 2, y = over(m, g - 25, g + 25); if (y != null) { g = y; a = m; } else b = m; }
      return g;
    }

    // How far under point p, against the car's up, the drawn road lies (less than 0: over it): the topmost face turned that way
    // from 12 over it to 14 under it, of the track's pieces and the land (their own places, wherever they're drawn from this
    // frame), or the plain. null: nothing there
    roadUnder(p, up) {
      const L = this.facesBy(p);
      let g = up[1] > 0.6 ? p[1] / up[1] : Infinity;   // (the plain, at 0)
      if (g > 14 || g < -12) g = Infinity;
      for (const { A, b, c, n, l } of L.t) {
        const nu = n[0] * up[0] + n[1] * up[1] + n[2] * up[2]; if (Math.abs(nu) < 0.6) continue;
        const dx = p[0] - A[0], dy = p[1] - A[1], dz = p[2] - A[2], d = (n[0] * dx + n[1] * dy + n[2] * dz) / nu;
        if (d < -12 || d > 14 || d >= g) continue;
        const x = dx - up[0] * d, y = dy - up[1] * d, z = dz - up[2] * d;   // (the point on the face's plane; in the triangle?)
        const v = ((y * c[2] - z * c[1]) * n[0] + (z * c[0] - x * c[2]) * n[1] + (x * c[1] - y * c[0]) * n[2]) / l, w = ((b[1] * z - b[2] * y) * n[0] + (b[2] * x - b[0] * z) * n[1] + (b[0] * y - b[1] * x) * n[2]) / l;
        if (v > -1e-3 && w > -1e-3 && v + w < 1.001) g = d;
      }
      return g === Infinity ? null : g;
    }

    // The game draws cars from camera-space integers and an integer camera: their places jitter by a unit or
    // two from frame to frame (and up and down by one). The car states hold them in 1/64 units
    // (state.playerstate / opponentstate .car_posWorld1): use those. Done as the frame arrives.
    preciseCars(f) {
      if (!f.cam) return;
      const m = this.mem, D = this.D << 4;
      const rl = a => { a = D + (a & 0xFFFF); return m[a] | (m[a + 1] << 8) | (m[a + 2] << 16) | (m[a + 3] << 24); };
      for (const [idx, st] of [[2, this.S.state + 338], [3, this.S.state + this.O.gs(546)]]) {
        const ptrs = [4, 6].map(k => this.rw(this.S.trkObjectList + idx * 14 + k));
        const x = rl(st) / 64, y = rl(st + 4) / 64, z = -rl(st + 8) / 64;
        let best = null, bd = 6 * 6;   // (only when it is clearly this frame's car)
        for (const o of f.objs) if (ptrs.includes(o.ptr)) { const d = (o.Wm[3] - x) ** 2 + (o.Wm[7] - y) ** 2 + (o.Wm[11] - z) ** 2; if (d < bd) { bd = d; best = o; } }
        if (best) { best.Wm[3] = x; best.Wm[7] = y; best.Wm[11] = z; }
      }
    }

    // TV and helicopter cameras (modes 3 and 1) aim at the followed car with integer angles: they turn in
    // steps of 1/1024 of a turn. Aim at the eased car instead, keeping the game's framing (the car's
    // direction in the game's camera space, smoothed) and the game's camera position. Changes q in place.
    aimCam(cur, ease, q, cp) {
      const mode = cur.mode != null ? cur.mode : this.mem[(this.D << 4) + this.S.cameramode];
      if (mode !== 1 && mode !== 3) { this.aim = null; return; }
      const idx = cur.who;
      const ptrs = [4, 6].map(f => this.rw(this.S.trkObjectList + idx * 14 + f));
      let o = null, bd = Infinity;
      for (const c of cur.objs) if (ptrs.includes(c.ptr)) { const d = (c.Wm[3] - cp.x) ** 2 + (c.Wm[7] - cp.y) ** 2 + (c.Wm[11] - cp.z) ** 2; if (d < bd) { bd = d; o = c; } }
      if (!o) { this.aim = null; return; }
      const M = ease(o), car = new T.Vector3(M[3], M[7], M[11]);
      // the game's framing this game frame: the car's direction in its camera space
      const gq = quat(cur.R), gc = new T.Vector3(cur.cam[0], cur.cam[1], -cur.cam[2]);
      const dGame = new T.Vector3(o.Wm[3], o.Wm[7], o.Wm[11]).sub(gc).applyQuaternion(gq).normalize();
      let A = this.aim;
      // the framing eases towards the game's on every display frame (not in a step each game frame: that was
      // the TV camera's jerk, every third frame at 60 Hz)
      if (!A || A.mode !== mode || A.cam.distanceToSquared(gc) > 300 * 300) A = this.aim = { mode, cam: gc.clone(), d: dGame.clone(), t: dGame.clone(), f: cur };   // (a cut: no glide)
      else { if (A.f !== cur) { A.f = cur; A.cam.copy(gc); A.t.copy(dGame); } if (!this.fx.stood) A.d.lerp(A.t, 1 - Math.exp(-(this.camDt || 0.016) / 0.35)).normalize(); }
      // the world direction to the eased car, turned so that it lands at A.d, no roll
      const w = car.sub(cp).normalize();
      const yaw = Math.atan2(-w.x, -w.z), pitch = Math.asin(Math.max(-1, Math.min(1, w.y)));
      const yawC = Math.atan2(A.d.x, -A.d.z), pitchC = Math.asin(Math.max(-1, Math.min(1, A.d.y)));
      q.setFromEuler(new T.Euler(pitch - pitchC, yaw + yawC, 0, 'YXZ')).invert();
    }

    // The in-car camera kept clear of the track: eased between the game's places it could pass a little under a banked
    // road or into a wall beside it, and faces aren't drawn from behind: the road vanished and the ground below showed
    // through. Rays from just above it, down its own up axis and down the world's, and from beside it to either side,
    // find the nearest surfaces; it is moved out along their normals to at least CLEAR from each.
    camClear(q, cp) {
      const CLEAR = 5, ray = this.clearRay || (this.clearRay = new T.Raycaster()), inv = q.clone().invert();
      const targets = this.statics.children.filter(c => c.visible).concat(this.dyn.mesh, this.dynFlat.mesh, this.ground);
      const up = new T.Vector3(0, 1, 0).applyQuaternion(inv), right = new T.Vector3(1, 0, 0).applyQuaternion(inv).setY(0).normalize();
      const nM = new T.Matrix3(), im = new T.Matrix4(), wreck = this.mem[(this.D << 4) + ((this.S.state + 0x152 + ((this.cur && this.cur.who || 2) - 2) * this.O.car + this.O.cs(0xC9)) & 0xFFFF)] !== 0;
      for (const d of [up.clone().negate(), new T.Vector3(0, -1, 0), right, right.clone().negate()]) {
        // (from only a little behind: far enough to catch a surface the camera has slipped a few units past, not so far
        // that a tunnel's roof or the far side of a wall is taken for it)
        const back = 15;
        ray.set(cp.clone().addScaledVector(d, -back), d); ray.near = 0; ray.far = back + CLEAR;
        const hit = ray.intersectObjects(targets, false).find(h => h.face);
        if (!hit) continue;
        const n = hit.face.normal.clone();
        if (hit.instanceId != null) { hit.object.getMatrixAt(hit.instanceId, im); n.applyMatrix3(nM.getNormalMatrix(im)); } else n.applyMatrix3(nM.getNormalMatrix(hit.object.matrixWorld));
        n.normalize(); if (n.dot(d) > 0) n.negate();   // (facing back along the ray: towards where the camera should be)
        // (not through the car's own road: upside down on a pipe's roof or a loop's top the ray down the world's began over that roof, in a low
        // car, and set the camera on the outside of it, in the open land. Only while it drives: a car that lies on its own roof has the ground there)
        if (n.dot(up) < -0.3 && !wreck && hit.object !== this.ground) continue;
        const dist = cp.clone().sub(hit.point).dot(n);
        if (dist < CLEAR) cp.addScaledVector(n, CLEAR - dist);
      }
    }
    // How near the camera must draw. Nothing nearer than NEAR is drawn, and a road or wall that came nearer than that in a part of the
    // picture was cut open there, with the land or the bright sky in the hole: the in-car camera of a low car up a pipe's side or on its
    // roof, the chase camera beside its wall. Then the nearest face's own distance, for that picture. V: the world to the camera
    nearFor(V, cp) {
      const P = this.cam.projectionMatrix.elements, r = NEAR * Math.hypot(1, (1 + Math.abs(P[8])) / P[0], (1 + Math.abs(P[9])) / P[5]), v = new T.Vector3(); let near = NEAR;
      const t = this.facesBy([cp.x, cp.y, cp.z]).t, plain = { A: [cp.x - 50, 0, cp.z - 50], b: [200, 0, 0], c: [0, 0, 200], n: [0, 1, 0] };
      for (const { A, b, c, n } of cp.y < r ? t.concat(plain) : t) {
        if (Math.abs(n[0] * (cp.x - A[0]) + n[1] * (cp.y - A[1]) + n[2] * (cp.z - A[2])) > r) continue;
        // (the part of it that is in the picture, cut at the picture's four sides, and at 1 before the camera: x and y at its edge as far as z, the distance)
        let F = [[0, 0], [1, 0], [0, 1]].map(([i, j]) => { v.set(A[0] + b[0] * i + c[0] * j, A[1] + b[1] * i + c[1] * j, A[2] + b[2] * i + c[2] * j).applyMatrix4(V); return [P[0] * v.x + P[8] * v.z, P[5] * v.y + P[9] * v.z, -v.z]; });
        for (const d of [q => q[2] - 1, q => q[2] - q[0], q => q[2] + q[0], q => q[2] - q[1], q => q[2] + q[1]]) F = F.flatMap((q, i) => {
          const o = F[(i || F.length) - 1], e = d(q), g = d(o), at = e < 0 !== g < 0 ? [o.map((x, k) => x + (q[k] - x) * g / (g - e))] : []; return e < 0 ? at : at.concat([q]); });
        for (const q of F) near = Math.min(near, q[2] * 0.95);
      }
      return near;
    }

    // The pipe's inside, for the chase camera: it stands over the car, and with the car up on the pipe's roof it stood outside, over the
    // tunnel in the bright land, the car a shade through the glass. So near a pipe the car is in, it is kept PIPE_IN from the pipe's
    // middle line, given up little by little past the pipe's ends. up: the car's own,
    // turned to that line in the pipe and away from it on top, over the glass. (moves cp; true: it did)
    inPipe(cp, p, up) {
      if (!this.pipes || this.pipes.ver !== this.worldVer) { this.pipes = { ver: this.worldVer, at: [] }; for (const [ptr, l] of this.wkey) if (this.shapeName(ptr) === 'pip2') this.pipes.at.push(...l); }
      let w = 0, P = null; const s = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
      for (const e of this.pipes.at) {
        const X = Math.abs(e.m.elements[0]) > 0.5, a = X ? cp.z + e.z : cp.x - e.x, o = X ? p.x - e.x : p.z + e.z;
        const h = p.y - e.y - PIPE_Y, d = Math.hypot(o, h), t = -((X ? up[0] : -up[2]) * o + up[1] * h) / (d || 1);
        const k = s((812 - Math.abs(a)) / 300) * s((170 - d) / 40) * Math.max(s((95 - d) / 40), s((t + 0.5) / 0.5)); if (k > w) { w = k; P = { e, X }; }
      }
      if (!w) return false;
      const { e, X } = P, o = X ? cp.x - e.x : cp.z + e.z, h = cp.y - e.y - PIPE_Y, l = Math.hypot(o, h); if (l <= PIPE_IN) return false;
      const k = w * (PIPE_IN / l - 1); cp.y += h * k; if (X) cp.x += o * k; else cp.z += o * k; return true;
    }

    followCam(now, cur, ease, q, cp) {
      const dt = this.fx.stood ? 0 : Math.min(0.1, Math.max(0, (now - (this.followT || now)) / 1000)); this.followT = now; this.camDt = dt;   // (aimCam eases with it too; none while the race stands, see fxClock)
      // a new race, or a restart (the game's frame counter goes back): the camera and the wheels start where the game
      // puts them, not easing from where the last race left them
      const gfr = this.rw(this.S.state + GAME_FRAME);
      this.raceReset = gfr + 20 < (this.followGf || 0); this.followGf = gfr;
      if (this.raceReset) { this.follow = null; this.aim = null; }
      if ((cur.mode != null ? cur.mode : this.mem[(this.D << 4) + this.S.cameramode]) !== 2) { this.follow = null; return; }
      // the followed car (player, or the opponent with F), eased exactly as it is drawn, and the place in it the game's camera
      // looks at (its own, before sinkCars)
      const A = this.chaseAt(cur);
      if (!A) { this.follow = null; return; }
      A.o.at = A.o.raw; ease(A.o); const M = A.o.at, p = new T.Vector3(M[3], M[7], M[11]);
      // where the game puts the camera from there, between its last frame and this one (its camera turning far in one frame, as
      // over the top of a loop, is a cut)
      const wrap = x => Math.atan2(Math.sin(x), Math.cos(x)), B = this.prev && this.prev.cam && this.prev.who === cur.who && (this.prev.mode == null || this.prev.mode === cur.mode) && this.easeA < 1 ? this.chaseAt(this.prev) : null;
      let { yaw: yaw0, dist, h } = A;
      const loop = A.loop || !!(B && B.loop);
      if (B && Math.abs(wrap(A.yaw - B.yaw)) < (loop ? 2.4 : 0.6)) { const e = this.easeA - 1; yaw0 += wrap(A.yaw - B.yaw) * e; dist += (dist - B.dist) * e; h += (h - B.h) * e; }
      let F = this.follow;
      // a new start, a reset after a crash, a replay jump, the other car: no swing
      let cut = false;
      if (!F || F.who !== cur.who || F.p.distanceToSquared(p) > 500 * 500) { F = this.follow = { yaw: yaw0, p: p.clone(), who: cur.who }; cut = true; }
      else {
        const d = wrap(yaw0 - F.yaw), was = F.at;
        if (Math.abs(was == null ? d : wrap(yaw0 - was)) > 2.4) { F.yaw = yaw0; F.sw = null; cut = true; }   // the game turned its camera round (looking back, a cut)
        else if (loop || F.sw) {
          // (round the car in a loop, loopTurn: its road is of flat pieces, the car's climb goes by leaps, so the camera is drawn
          // along as by a spring: no jolt as it sets off or arrives. e: how far it has still to go, v: how fast it goes)
          const S = F.sw || (F.sw = { e: d, v: 0 }); if (was != null && S.on) S.e += wrap(yaw0 - was); S.on = true;
          const w = LOOP_PULL, x = Math.exp(-w * dt), j = w * S.e - S.v; S.e = (S.e + j * dt) * x; S.v = w * S.e - j * x;
          F.yaw = yaw0 - S.e; if (!loop && Math.abs(S.e) < 0.02 && Math.abs(S.v) < 0.2) F.sw = null;
        }
        else {
          F.yaw += d * (1 - Math.exp(-dt / FOLLOW_LAG));
          const e = wrap(F.yaw - yaw0);   // never further off the game's angle than MAX_SWING
          if (Math.abs(e) > MAX_SWING) F.yaw = yaw0 + Math.sign(e) * MAX_SWING;
        }
      }
      F.p.copy(p); F.at = yaw0;
      // (its distance and height glide where the game lifts it over a hill or moves it off a slope: CAM_DAMP seconds)
      const k = cut ? 1 : 1 - Math.exp(-dt / CAM_DAMP);
      F.dist = cut ? dist : F.dist + (dist - F.dist) * k;
      F.h = cut ? h : F.h + (h - F.h) * k;
      // (a car crashed, or standing on its nose: the camera round to where it sees it, if it must; asked again as either has moved)
      const cs = o => (this.D << 4) + ((this.S.state + 0x152 + (cur.who - 2) * this.O.car + this.O.cs(o)) & 0xFFFF), down = this.mem[cs(0xC9)] === 1 || M[5] < 0.6 && this.mem[cs(0x2C) + 1] < 5;
      if (!down) F.out = F.outAt = null;
      else if (!F.outAt || Math.abs(F.outAt[0] - p.x) + Math.abs(F.outAt[1] - p.y) + Math.abs(F.outAt[2] - p.z) + 60 * Math.abs(F.outAt[3] - F.yaw) + Math.abs(F.outAt[4] - F.dist - F.h) > 6) { F.outAt = [p.x, p.y, p.z, F.yaw, F.dist + F.h]; F.out = this.wayRound(p, F.yaw, F.dist, F.h, F.out || 0); }
      F.side = cut ? F.out || 0 : (F.side || 0) + ((F.out || 0) - (F.side || 0)) * (1 - Math.exp(-dt / 0.2));
      const yaw = Math.abs(F.side) < 1e-3 ? F.yaw : F.yaw + F.side;
      cp.set(p.x + Math.sin(yaw) * F.dist, p.y + F.h, p.z + Math.cos(yaw) * F.dist);
      // (clear of the road it came along, as the game keeps it on the lower half of a ramp: on the upper half its place is under the
      // road, going down, and there was nothing but the dark inside of the ramp to see)
      let up = F.h; if (!loop && !F.sw && M[5] > 0.5 && !this.atLoop(M)) { const g = this.roadBack(p, cp); if (g != null && cp.y < g + CAM_OVER) { cp.y = g + CAM_OVER; up = cp.y - p.y; } }
      // and it looks at the car from wherever that is, as the game's does (at the point CHASE_UP over it, never tipped to the
      // side): the angle worked out from the two places drawn, not eased on its own. Eased apart from the camera's place (it was,
      // from the game's whole steps of 1/1024 of a turn, 14 pixels of a 4758 wide picture each) it was late or early by turns,
      // and the car slid from side to side on the screen at every touch of the wheel
      if (this.inPipe(cp, p, [M[1], M[5], M[9]])) q.setFromEuler(new T.Euler(Math.atan2(p.y + CHASE_UP - cp.y, Math.hypot(p.x - cp.x, p.z - cp.z)), Math.atan2(cp.x - p.x, cp.z - p.z), 0, 'YXZ')).invert();
      else q.setFromEuler(new T.Euler(Math.atan2(CHASE_UP - up, F.dist), yaw, 0, 'YXZ')).invert();
    }

    // The chase camera (camera mode 2) as in a modern racer: the game's camera swings around the followed car's vertical axis,
    // trailing the angle the game puts it at, so the car is seen to turn and slide. Distance, height, pitch and the car's
    // place on screen stay the game's. (followCam changes q and cp in place.)
    // Where the game puts it from the car in frame f: { o: the car, yaw, dist, h }. The game reckons it from the car's heading and
    // the camera's own distance and angles, in whole units and steps, then lifts it clear of the ground. Within that
    // rounding it is reckoned here again without it (a unit is 11 pixels at the car, 4758 wide); further off, the game moved it: its place then.
    chaseAt(f) {
      if (f.chase !== undefined) return f.chase;
      const ptrs = [4, 6].map(k => this.rw(this.S.trkObjectList + f.who * 14 + k)), c = [f.cam[0], f.cam[1], -f.cam[2]];
      let o = null, bd = Infinity;
      for (const x of f.objs) if (ptrs.includes(x.ptr) && x.raw) { const d = (x.raw[3] - c[0]) ** 2 + (x.raw[7] - c[1]) ** 2 + (x.raw[11] - c[2]) ** 2; if (d < bd) { bd = d; o = x; } }
      if (!o) return f.chase = null;
      const K = Math.PI / 512, W = o.raw, [D, az, el] = f.custom, a = Math.atan2(W[2], W[10]) + (az - 512) * K, r = D * Math.cos(el * K);
      const v = [Math.sin(a) * r, D * Math.sin(el * K), Math.cos(a) * r], g = [c[0] - Math.floor(W[3]), c[1] - Math.floor(W[7]), c[2] + Math.floor(-W[11])];
      const off = Math.hypot(g[0] - v[0], g[1] - v[1], g[2] - v[2]), t = Math.max(0, Math.min(1, (off - 2.5) / 2.5)), w = t * t * (3 - 2 * t);
      for (let i = 0; i < 3; i++) v[i] += (g[i] - v[i]) * w;
      const L = this.atLoop(W) && !(W[5] > 0 && W[6] > 0 && !o.ws.on.some(Boolean)) ? this.loopTurn(W) : null;   // (nor one in the air nose down over such a piece)
      return f.chase = { o, loop: L != null, yaw: Math.atan2(v[0], v[2]) + (L || 0), dist: Math.hypot(v[0], v[2]), h: v[1] };
    }

    // (that turn is for a loop, a pipe or a corkscrew only: a car coming down nose first from a long jump is as steep, and the camera
    // swung to the side just before it landed)
    atLoop(W) {
      if (!this.loops || this.loops.ver !== this.worldVer) { this.loops = { ver: this.worldVer, at: [] }; for (const [ptr, l] of this.wkey) if (/^(loop|vcor|pipe|pip2|spip|hpip)$/.test(this.shapeName(ptr) || '')) this.loops.at.push(...l); }
      return this.loops.at.some(e => Math.abs(e.x - W[3]) < 520 && Math.abs(-e.z - W[11]) < 520);
    }

    // Over the top of a loop the car's heading turns about in one frame as it passes the upright, and the game's camera with
    // it: a cut, twice a loop. Here the camera goes round the car meanwhile, as the car climbs from LOOP_A to as far past the
    // upright: how much further round (radians) than the game has it, for the car at W (rows of a 3x4); null: not so steep. Off its road's own
    // heading H, in which the car pitches (H is steady all through, where the heading itself is undone near the upright)
    loopTurn(W) {
      const s = Math.min(1, Math.abs(W[6])), climb = Math.asin(s), x = ((W[5] < 0 ? Math.PI - climb : climb) - LOOP_A) / (Math.PI - 2 * LOOP_A);
      if (climb <= LOOP_A) return null;
      const hx = W[2] * W[5] - W[1] * W[6], hz = W[10] * W[5] - W[9] * W[6], t = x * x * x * (x * (x * 6 - 15) + 10);
      const d = Math.atan2(hx, hz) + Math.PI * t * LOOP_SIDE - Math.atan2(W[2], W[10]); return Math.atan2(Math.sin(d), Math.cos(d));
    }

    // A plain depth buffer (?zslice=0: the logarithmic one, as before; ?zslice=K: K ranges), no depth written by the fragment shaders (the GPU tests depth before
    // shading again), the log depth's precision kept by drawing the view in K depth ranges, farthest first, the depth
    // cleared between (each range a ratio of FAR / NEAR ** (1 / K) from near to far end); the decals' depth bias (ZBIAS)
    // moved to the vertex shader, the same displacement as the log depth's
    zWrap(r) {
      const draw = r.render.bind(r), sz = new T.Vector2();
      r.render = (sc, cam) => {
        const K = ZSLICE, E = Array.from({ length: K + 1 }, (_, i) => NEAR * (FAR / NEAR) ** (i / K));
        const rt = r.getRenderTarget(); if (rt) ZVP.value.set(rt.width, rt.height); else ZVP.value.copy(r.getDrawingBufferSize(sz));
        if (sc !== this.scene || (cam !== this.cam && cam !== this.reflCam) || K < 2) return draw(sc, cam);
        const e = cam.projectionMatrix.elements, z10 = e[10], z14 = e[14], inv = cam.projectionMatrixInverse.clone(), sm = r.shadowMap.autoUpdate;
        const bg = this.bgDyn && this.bgDyn.mesh, bgv = bg && bg.visible;
        try {
          // (the background, drawn without depth test, first and alone over the whole range: its shapes stand at any distance, and
          // cut by a range's near and far planes they lost what lay in the others; no shadow maps drawn with it)
          if (bgv) { const vis = sc.children.map(c => c.visible); sc.children.forEach(c => { c.visible = c === bg || c.isLight || (c.visible && !c.isMesh && !c.isGroup); });
            r.shadowMap.autoUpdate = false; draw(sc, cam); r.shadowMap.autoUpdate = sm; sc.children.forEach((c, i) => { c.visible = vis[i]; }); bg.visible = false; }
          for (let i = K - 1; i >= 0; i--) {
            const n = i ? E[i] * (1 - 1e-4) : E[0], f = E[i + 1];   // (each range a hair into the next nearer one: no crack between)
            e[10] = (f + n) / (n - f); e[14] = 2 * f * n / (n - f); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
            if (i < K - 1) { r.clearDepth(); r.shadowMap.autoUpdate = false; }   // (the shadow maps once)
            draw(sc, cam);
          }
        } finally { e[10] = z10; e[14] = z14; cam.projectionMatrixInverse.copy(inv); r.shadowMap.autoUpdate = sm; if (bg) bg.visible = bgv; }
      };
    }

    // The clock of all that goes on by itself (dust, fire, spray, rain, lightning, moving water, clouds, the cameras' swing): the
    // display's, but it stands while the race stands, paused (P), under a dialog, in a stopped replay, so each goes on from where it
    // was. The race stands when the game's frame counter does, once the view has played up to its last frame. Not so the wait at the
    // start line: the counter rests there too, but the game draws on. (lag: how long it has stood in all; stood: the cameras and the
    // sky's colours as well, but for a second after a camera was moved by hand, or a jump, in a stopped replay)
    fxClock(now, race, rt) {
      const K = this.fx, h = this.hist, f = h[h.length - 1], gap = K.at == null ? 0 : now - K.at, paused = !!root.stuntsPaused, nu = f !== K.f; K.at = now; if (K.still && ((f.gf - K.gf) & 0xFFFF) > 8) K.moved = now;
      if (!race || f.gf !== K.gf || nu && !paused && !this.mem[(this.D << 4) + this.S.game_replay_mode]) { K.go = now; K.still = false; }
      else {
        if (nu && (f.mode !== K.f.mode || f.who !== K.f.who || [0, 1, 2].some(i => f.cam[i] !== K.f.cam[i] || f.custom[i] !== K.f.custom[i]))) K.moved = now;
        if (!K.still) K.still = paused ? rt >= f.t : now - K.go > 250;
      }
      if (f.gf + 20 < K.gf) root.StuntsWeather.hit = null;   // (a restart, or a new race: no flash left over from the last one, which stood with its race)
      K.f = f; K.gf = f.gf; K.stood = K.still && now - K.moved > 1000;
      if (this.fxNow != null && (K.still || K.hid || gap > 1000)) K.lag = now - this.fxNow; else this.fxNow = now - K.lag;   // (hid: the race out of sight meanwhile)
      K.hid = false; return this.fxNow;
    }

    // The track menu asks for its overview to be built now: its shapes and horizon are freed as soon as this is done, or the game has waited long
    // enough. Asked at every picture, and by a clock of the page's (main.js): a window out of sight, or a graphics chip busy with a first start's shaders,
    // gets no pictures, and the track was then built from what lay in that memory next, a windmill as wide as the sky, till another track was chosen
    takeTrack() {
      const Wd = this.W;
      if (Atomics.load(Wd, 2) !== Atomics.load(Wd, 3)) {
        this.shapeMemo = new Map();
        this.worldVer = Wd[0]; this.pvMem = this.mem.slice(); this.buildWorld();   // (always: the shapes in memory are this track's now. A copy kept: they are gone right after, and Detailed models or the light switched on that screen needs them again, renderPreview)
        try { this.horizonNative(); } catch (_) {}
        this.pvGround = this.groundColor();
        { const c = this.rw(this.S.skybox_sky_color) & 255, p = this.pal; this.pvSky = new T.Color(p[c * 3] / 63, p[c * 3 + 1] / 63, p[c * 3 + 2] / 63).convertSRGBToLinear(); }
        Atomics.store(Wd, 3, Atomics.load(Wd, 2)); Atomics.notify(Wd, 3);
      }
    }

    renderModern(now, keep) {
      const I = this.I, seq = I[1], Wd = this.W;
      // (shapes looked up once a frame of the game's: see shape. In a race, the same track and the same kind of pieces; else once a picture)
      if (!this.shapeMemo || seq !== this.seq || !this.raceView || Wd[0] !== this.worldVer || Atomics.load(Wd, 2) !== Atomics.load(Wd, 3) || this.madeFor !== this.madeWith()) this.shapeMemo = new Map();
      this.takeTrack();
      if (this.W[0] !== this.worldVer) { this.worldVer = this.W[0]; this.buildWorld(); }
      // Game frames arrive about 20 times a second, unevenly. Each gets a steady timestamp (one smoothed
      // period after the last, pulled gently towards when it arrived) and the view plays a little behind,
      // always between the two frames around its clock: motion never jumps when a frame comes early or late.
      if (seq !== this.seq) {
        this.seq = seq; this.lastFrame = now; this.previewShown = false;
        const f = this.snapshot(now), h = this.hist || (this.hist = []), last = h[h.length - 1];
        this.placeModern(f); this.preciseCars(f); this.addOpponent(f); this.sinkCars(f);
        // (the game's horizon now and then not matched for a frame: the last match stands (its colour bands are the
        // track's scenery's, the same all race); without it, the frame's sky fell back to the plain sky colour: the
        // horizon's haze and gradient flashed off)
        if (f.cam) { f.sky = this.matchSky(); if (f.sky) this.skyKeep = f.sky; else if (this.skyKeep) f.sky = this.skyKeep; }
        // Timestamps from the game's own frame counter (state.game_frame), the game's period apart
        // (1000 / framespersec, corrected slowly by how fast frames really come): a frame drawn again without
        // the game moving on (before the start: ~200 a second) replaces the last, a frame missed counts double.
        // How late frames arrive against these timestamps is tracked near its upper envelope (see the clock).
        const gf = this.rw(this.S.state + GAME_FRAME), Pn = 1000 / ((this.S.framespersec != null && this.rw(this.S.framespersec)) || 20);
        const steps = last && last.gf != null ? (gf - last.gf) & 0xFFFF : -1;
        f.gf = gf;
        if (f.cam) { const cc = k => this.s16(this.rw(this.S['custom_camera_' + k])); f.custom = [cc('distance'), cc('azimuth_angle'), cc('elevation_angle')]; }
        if (f.cam) f.st = [this.carFromState(2), this.carFromState(3)], f.me = f.st[0];   // (read with the frame's clock: the cars' places when not drawn, for the ghost and the tyre marks)
        if (f.cam && !f.sky && steps === 0 && this.skyKeep) f.sky = this.skyKeep;   // (a picture drawn again in a paused race, in the other look: the game does not draw its sky again, the last one stands)
        if (f.cam && last && last.cam && now - last.arr < 400 && steps >= 0 && steps <= 8) {
          if (steps === 0) { f.t = last.t; f.arr = last.arr; h[h.length - 1] = f; }
          else {
            const G = this.gaps; G.push((now - last.arr) / steps); if (G.length > 15) G.shift();
            const med = G.slice().sort((x, y) => x - y)[G.length >> 1];
            this.period += (Math.min(Pn * 1.5, Math.max(Pn * 0.8, med)) - this.period) * 0.05;
            f.t = last.t + steps * this.period;
            const lat = now - f.t;
            if (Math.abs(lat - this.late) > 3 * this.period) this.late = lat;   // (a stall or a burst: at once)
            else this.late += (lat - this.late) * (lat > this.late ? 0.3 : 0.02);
            f.arr = now; h.push(f); if (h.length > 6) h.shift();
          }
        } else if (!f.cam && last && !last.cam && now - last.arr < 400) {
          // (menus, the car select: no game frame counter; as before)
          const gap = Math.min(150, Math.max(16, now - last.arr));
          this.period = this.period ? this.period + (gap - this.period) * 0.08 : gap;
          const expect = last.t + this.period;
          f.t = expect + Math.max(-0.5, Math.min(0.5, (now - expect) / this.period)) * this.period * 0.25;
          f.arr = now; h.push(f); if (h.length > 6) h.shift();
        } else { h.length = 0; this.playT = null; this.late = 0; this.clockOff = null; this.gaps = []; this.period = Pn; f.arr = now; h.push(f); }
      }
      const hist = this.hist;
      if (!hist || !hist.length || (now - this.lastFrame > 400 && !keep)) { this.fx.hid = true; return false; }
      // the playback clock: runs with the display, PLAY_DELAY periods behind the frames' timestamps (shifted by
      // how late they come); the shift changes by at most CLOCK_SLEW of the elapsed time (a far-off one, after
      // a stall or at the start, at once); never backwards, except to resynchronise
      const P_ = this.period || 50, L_ = this.late || 0;
      if (this.clockOff == null || Math.abs(L_ - this.clockOff) > 2 * P_) this.clockOff = L_;
      else { const st = CLOCK_SLEW * Math.max(0, now - (this.clockNow || now)); this.clockOff += Math.max(-st, Math.min(st, L_ - this.clockOff)); }
      this.clockNow = now;
      let rt = now - P_ * PLAY_DELAY - this.clockOff;
      if (this.playT != null && rt < this.playT && this.playT - rt < 2 * P_) rt = this.playT;
      this.playT = rt;
      let j = hist.length - 1;
      while (!this.ogHide && j > 0 && hist[j - 1].t > rt) j--;   // (OG mode: the newest frame, the one the original's picture shows, for the ghost on it)
      if (j === 0 && hist.length > 1) j = 1;
      const cur = this.cur = hist[j], prev = this.prev = j > 0 ? hist[j - 1] : null, race = this.raceView = !!cur.cam;
      this.previewView = cur.preview; this.introView = !!cur.stars; const clk = this.fxClock(now, race, rt);
      if (race) this.pvMem = null;
      if (race && this.madeFor !== this.madeWith() && this.wkey) { const e = this.domeEased; this.buildWorld(); this.domeEased = e; }   // (the sky's colours stay: put straight to where they ease to, a paused race's horizon turned green till it went on. Detailed models, or the light by the hour, switched in the Effects menu: the track's pieces made again, in a race only: elsewhere its shapes aren't in memory, and the next race builds them anyway)
      if (cur.preview) return this.renderPreview(now);
      this.pvT0 = null; this.stage.visible = true; if (this.pvFrame) this.pvFrame.visible = false;
      // (OG mode: nothing eased, the original's own frame, for the ghost laid on its picture: ogGhostDraw)
      const a = this.easeA = prev && !this.ogHide ? Math.max(0, Math.min(1, (rt - prev.t) / Math.max(1, cur.t - prev.t))) : 1;
      // ease moving shapes from the same shape in the previous frame (nearest in the world)
      const byPtr = new Map();
      if (prev && a < 1) for (const o of prev.objs) { if (!byPtr.has(o.ptr)) byPtr.set(o.ptr, []); byPtr.get(o.ptr).push(o); }
      // (once per object a frame: asked for by every buffer, shadow and mark, it was worked out and a new array made each time; issue 37)
      const eased = new Map();
      const ease = o => {
        if (o.fixed) return o.Wm;
        const list = byPtr.get(o.ptr);
        if (!list && !o.raw) return o.Wm;
        let r = eased.get(o); if (r) return r;
        let best = null, bd = 250 * 250;
        for (const po of list || []) { const d = (po.Wm[3] - o.Wm[3]) ** 2 + (po.Wm[7] - o.Wm[7]) ** 2 + (po.Wm[11] - o.Wm[11]) ** 2; if (d < bd) { bd = d; best = po; } }
        const mix = (p, q) => q.map((v, i) => p[i] + (v - p[i]) * a), raw = !best ? o.raw : o.raw && best.raw ? mix(best.raw, o.raw) : null;
        // (a car: the game's places eased, then set on the road where it is now: between two of them the road bends, the line doesn't)
        r = raw ? this.onRoad(o, raw, best ? mix(best.ws.out, o.ws.out) : o.ws.out, best ? mix(best.ws.on, o.ws.on) : o.ws.on, this.ogHide ? null : clk) : !best ? o.Wm : mix(best.Wm, o.Wm); eased.set(o, r); if (raw) o.at = raw; return r;
      };
      const [p5, p8, p9, p10] = cur.p;
      const k = this.ogHide ? 1 : this.wide || 1;   // widescreen: the 4:3 frame is the middle 1/k of the canvas (OG mode: the 4:3 frame alone)
      this.cam.projectionMatrix.set(
        p9 / 160 / k, 0, -(p5 / 160 - 1) / k, 0,
        0, p10 / 100, -(1 - p8 / 100), 0,
        0, 0, (FAR + NEAR) / (NEAR - FAR), 2 * FAR * NEAR / (NEAR - FAR),
        0, 0, -1, 0);
      this.cam.projectionMatrixInverse.copy(this.cam.projectionMatrix).invert();

      this.introStars(cur, ease);

      LINE_PX.value = 0.3;
      // camera: view = (S Rc S) T(-S cam), eased between game frames
      const view = new T.Matrix4();
      if (race) {
        const q = quat(cur.R), cp = new T.Vector3(cur.cam[0], cur.cam[1], -cur.cam[2]);
        // (a cut: the TV camera moving to its next post, a camera key: no gliding between the two places)
        const cut = prev && (Math.hypot(prev.cam[0] - cur.cam[0], prev.cam[1] - cur.cam[1], prev.cam[2] - cur.cam[2]) > 900 || quat(prev.R).angleTo(q) > 0.6
          || prev.who !== cur.who || (prev.mode != null && cur.mode != null && prev.mode !== cur.mode));   // (the other car, T; another camera, C: from in car to high is near enough to glide, and the glide passed right by the car, drawn huge)
        if (prev && a < 1 && !cut) {
          q.copy(quat(prev.R).slerp(q, a));
          // (a curve through the game's camera positions, not a straight line between two: over a crest the
          // straight line runs under the road, and the in-car view looked out from beneath it)
          const H = this.hist, P0 = H[j - 2] && H[j - 2].cam ? H[j - 2] : prev, P3 = { cam: [0, 1, 2].map(k => 2 * cur.cam[k] - prev.cam[k]) };   // (the next point extrapolated: the curve's end never changes while it is run)
          const cr = k => { const p0 = P0.cam[k], p1 = prev.cam[k], p2 = cur.cam[k], p3 = P3.cam[k], t = a, t2 = t * t, t3 = t2 * t;
            return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - p0 - 3 * p2 + p3) * t3); };
          const jump = Math.hypot(P0.cam[0] - prev.cam[0], P0.cam[1] - prev.cam[1], P0.cam[2] - prev.cam[2]) > 900 || quat(P0.R).angleTo(quat(prev.R)) > 0.6 || P0.who !== prev.who || (P0.mode != null && prev.mode != null && P0.mode !== prev.mode);   // (a cut just before: no curve through it)
          if (jump) cp.lerpVectors(new T.Vector3(prev.cam[0], prev.cam[1], -prev.cam[2]), cp, a);
          else cp.set(cr(0), cr(1), -cr(2));
        }
        // debugging: view.debugCam = { x, y, z, yaw, pitch } (stunts world, angles in degrees) looks from there instead
        const dc = this.debugCam;
        if (!dc && !this.ogHide) { this.followCam(now, cur, ease, q, cp); this.aimCam(cur, ease, q, cp);
          if ((cur.mode != null ? cur.mode : this.mem[(this.D << 4) + this.S.cameramode]) === 0) this.camClear(q, cp); }
        if (dc) { cp.set(dc.x, dc.y, -dc.z); q.setFromEuler(new T.Euler(-dc.pitch * Math.PI / 180, -dc.yaw * Math.PI / 180, 0, 'YXZ')).invert(); }
        view.makeRotationFromQuaternion(q).multiply(new T.Matrix4().makeTranslation(-cp.x, -cp.y, -cp.z));
        this.camPos = cp;
        { const n = this.nearFor(view, cp), P = this.cam.projectionMatrix; if (n < NEAR) { P.elements[10] = (FAR + n) / (n - FAR); P.elements[14] = 2 * FAR * n / (n - FAR); this.cam.projectionMatrixInverse.copy(P).invert(); } }
      } else this.camPos = new T.Vector3();
      this.cam.matrixWorldInverse.copy(view); this.cam.matrixWorld.copy(view).invert();
      const camWorld = this.cam.matrixWorld;

      // static meshes follow the shapes' current vertices (animated in place, e.g. windmill sails) and the
      // alternating paint jobs, so decorations move at any distance
      if (race) {
        const E4 = this.mem[(this.D << 4) + this.S.byte_3C0C6 + (this.rw(this.S.state + GAME_FRAME) & 15)];
        for (const im of this.statics.children) {
          const gr = im.userData, paint = gr.paint < 0 ? E4 : gr.paint;
          if (gr.paint < 0) {   // (windmill sails: turned smoothly, see sailInfo)
            const si = this.sailInfo(gr.hi);
            if (si) {
              const gT = prev && prev.gf != null && ((cur.gf - prev.gf) & 0xFFFF) <= 8 ? prev.gf + ((cur.gf - prev.gf) & 0xFFFF) * a : cur.gf, q = Math.floor(((gT % 16) + 16) % 16 * 12 + 0.5) % 192;   // (12 turns a game frame: an even 4 a display frame at 60 Hz, the game's 20)
              if (gr.sailQ !== q || !im.geometry.userData.key || im.geometry.userData.key.indexOf(':sail') < 0) {
                // (each of the 192 turns made once and kept: a new geometry a frame would pile up on the GPU)
                const sg = gr.sailGeos || (gr.sailGeos = []);
                if (!sg[q]) { const g = this.sailGeo(si, q, gr.layer); if (g) sg[q] = withSec(g, gr); }
                if (sg[q]) { im.geometry = sg[q]; gr.sailQ = q; }
              }
              continue;
            }
          }
          const key = this.shape(gr.hi, paint).key, was = im.geometry.userData.key;
          if (key === was) continue;
          // (only the vertices and the paint (the alternating ones: windmill sails) may have changed: anything else
          // means the memory now holds something else, as when a race ends and the game loads other shapes there)
          if (!was || key.split(':').slice(0, 4).join(':') !== was.split(':').slice(0, 4).join(':')) continue;
          const g = this.shapeGeo(gr.hi, paint, gr.layer);
          // (each paint's geometry made once and kept, as the sails' turns: a new one at each change of paint piled up on the
          // GPU, a vertex array and a geometry more each time)
          if (g) { const sg = gr.secOf || (gr.secOf = new WeakMap()); if (!sg.has(g)) sg.set(g, withSec(g, gr)); im.geometry = sg.get(g); }
        }
        this.viewSectors();
      }

      // static meshes: hide the instances the original drew this frame (they come from the capture)
      for (const h of this.hidden) { h.im.setMatrixAt(h.j, h.m); h.im.instanceMatrix.needsUpdate = true; }
      this.hidden = [];
      this.statics.visible = race; if (this.loStatics) this.loStatics.visible = race;
      // (out of a race (the car select): only the car and its turntable's shadow; the world's other layers, filled from
      // a frame where the game was between pictures, showed the track's land through the car's window for a frame)
      for (const m of [this.dyn.mesh, this.dynFlat.mesh, this.bgDyn.mesh, this.cloudDyn.mesh]) if (m) m.visible = race;
      const zero = new T.Matrix4().makeScale(0, 0, 0);
      const draw = [], back = [], flat = [], cars = [], clouds = [];
      const carPtrs = new Set();
      // (front wheels: which shapes are which car, and their steering eased)
      { this.carIdx = new Map(); this.steerS = this.steerS || [0, 0, 0, 0]; this.steerRaw = this.steerRaw || [0, 0, 0, 0];
        const dts = Math.min(0.1, Math.max(0, (clk - (this.steerT || clk)) / 1000)); this.steerT = clk;
        for (const ci of [2, 3]) {
          for (const f of [4, 6]) this.carIdx.set(this.rw(this.S.trkObjectList + ci * 14 + f), ci);
          const raw = this.s16(this.rw(this.S.state + 0x152 + (ci - 2) * this.O.car + this.O.cs(0x20))); this.steerRaw[ci] = raw;
          const target = (raw >> 1) * 2 * Math.PI / 1024;
          if (!race || this.raceReset) this.steerS[ci] = target;   // (outside races, and at a new start: no easing carried over from the last one)
          else this.steerS[ci] += (target - this.steerS[ci]) * (1 - Math.exp(-dts / 0.06));
        } }
      if (race) for (const i of [2, 3]) for (const f of [4, 6]) carPtrs.add(this.rw(this.S.trkObjectList + i * 14 + f));
      for (const o of cur.objs) {
        if ((o.flags & 3) === 3) { (this.isCloud(o) ? clouds : back).push(o); continue; }
        if (race && o.ptr === this.S.game3dshapes + 111 * 22) continue;   // the truck the car starts in: left out (its shape the 111th of game3dshapes, 0x7FD6 in 1.1)   // horizon decoration (sky shapes)
        if (race && this.wkey) {
          // the static instance of this shape at (nearly) the same place: the captured one replaces it
          let hit = null, bd = 64;
          for (const c of this.wkey.get(o.ptr) || []) { const d = (c.x - o.wp[0]) ** 2 + (c.y - o.wp[1]) ** 2 + (c.z - o.wp[2]) ** 2; if (d < bd) { bd = d; hit = c; } }
          if (hit && hit.lo) continue;
          if (hit && (this.isTerrain(o.ptr) || this.isHillRoad(o.ptr) || this.isFence(o.ptr))) continue;   // (the land, hills and slopes, and roads up them: always the static one; the captured one's points, worked out here, meet its static neighbours' a hair off, and the sky showed between)
          if (hit && hit.im.userData.sailQ != null) continue;   // (a windmill: its static instance turns its sails smoothly, the original's own drawing would step them)
          if (hit) {
            hit.im.setMatrixAt(hit.j, zero); hit.im.instanceMatrix.needsUpdate = true; this.hidden.push(hit);
            // its exact placement (the game's camera-space numbers are 16-bit: they jitter against neighbours)
            const e = hit.m.elements;
            o.Wm = [e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]];
            o.fixed = true; o.hit = hit;
          }
        }
        o.layer = race && this.terrain && !this.terrain.has(o.ptr) ? LAYER : 0;
        if (race && this.carIdx && (cur.mode != null ? cur.mode : this.mem[(this.D << 4) + this.S.cameramode]) === 0 && this.carIdx.get(o.ptr) === cur.who) continue;   // (seen from inside, a car is not drawn, as in the original: the opponent's filled its own view)
        (!race || carPtrs.has(o.ptr) ? cars : this.shape(o.ptr, o.paint).flat ? flat : draw).push(o);
      }
      // ease moving shapes from the same shape in the previous frame (nearest in the world)
      // the camera inside a shape (the truck at the start): show only the faces the original drew, so the
      // walls around the camera stay hidden as in the original; otherwise every face, depth-tested (the
      // original drops polygons that cross its near limit, e.g. the road right under the chase camera)
      // (the in-car camera: never. It sits within a few dozen units of the road, so on a banked corner (not level) the
      // road the game dropped at its near limit went too, the tile under the car with it, and the ground below showed
      // through; every face is drawn instead, and camClear keeps the camera above the road. Nor in a pipe: the chase camera, kept
      // inside it (inPipe), isn't where the original had it, and a part of the roof was missing)
      const cw = this.camPos, inCar = race && (cur.mode != null ? cur.mode : this.mem[(this.D << 4) + this.S.cameramode]) === 0;
      for (const o of draw.concat(flat)) {
        const W = o.Wm, bb = this.shape(o.ptr, o.paint).bb, dx = cw.x - W[3], dy = cw.y - W[7], dz = cw.z - W[11];
        // local (mirrored) = R^T d; shape space z is mirrored back
        const lx = W[0] * dx + W[4] * dy + W[8] * dz, ly = W[1] * dx + W[5] * dy + W[9] * dz, lz = -(W[2] * dx + W[6] * dy + W[10] * dz);
        o.inside = race && !inCar && !/^h?pip/.test(this.shapeName(o.ptr)) && lx > bb[0] - 4 && lx < bb[3] + 4 && ly > bb[1] - 4 && ly < bb[4] + 4 && lz > bb[2] - 4 && lz < bb[5] + 4;
        o.camL = [lx, ly, lz];
      }
      // a captured piece the camera isn't inside: its static instance after all (needed only for the faces the original
      // drops round its camera). Drawn from the game's frame, a piece misses the static one's culling by view sector, and
      // showed faces it hides: a bridge deck's piece changed shade, a far ramp popped, as each was captured or let go
      for (const list of [draw, flat]) for (let i = list.length; i--;) {
        const o = list[i];
        if (!o.fixed || o.inside || !o.hit) continue;
        o.hit.im.setMatrixAt(o.hit.j, o.hit.m); o.hit.im.instanceMatrix.needsUpdate = true; list.splice(i, 1);
      }
      // wheels roll with the distance each car travels (sign: along or against its nose)
      this.roll = this.roll || new Map();
      for (const o of cars) {
        const M = ease(o), r = this.roll.get(o.ptr) || { d: 0, p: null };
        const p = new T.Vector3(M[3], M[7], M[11]);
        if (r.p) { const dv = p.clone().sub(r.p); if (dv.length() < 400) r.d += dv.length() * Math.sign(dv.x * M[2] + dv.y * M[6] + dv.z * M[10] || 1); }
        r.p = p; this.roll.set(o.ptr, r); o.roll = r.d;
      }
      this.dyn.fill(this, draw, ease, true);
      // (a see-through road the camera is in (a ramp's upper half, a raised road, the drawbridge), drawn from the game's frame: in the place its
      // static instance has among the see-through pieces. It came before them all, and the road beyond a ramp, seen through it until
      // then, was gone from one picture to the next as the camera came into the ramp)
      { const o = draw.find(o => o.inside && o.hit && o.hit.im && /^(ramp|sram|elrd|elsp|brid|zram|zsra|zelr|zesp|zbri)$/.test(this.shapeName(o.ptr) || '')); this.dyn.mesh.seeId = o ? o.hit.im.id - 0.5 : undefined; }
      // (a crashed car crumples: see crumple(); its crash as the explosions keep it. A race's first picture, a crash's replay looked at: they
      // are told of it before the cars are bent, or the car stood whole in its own smoke)
      if (race && !(this.boomFx && this.boomFx.gf)) this.explosions(clk, race, camWorld);
      for (const o of cars) { const c = this.boomFx && this.boomFx.cars && this.boomFx.cars[this.carIdx && this.carIdx.get(o.ptr)]; const cr = c && race && FX.crumple ? { k: Math.min(1, (clk - c.t0) / 250), seed: c.seed, dx: c.dx, dz: c.dz } : this.debugCrumple;
        if (!cr) { o.crumple = null; continue; }
        const sh = this.shape(o.ptr, o.paint);
        if (sh.ext == null) { sh.ext = 1; for (const p of sh.prims) if (!p.wheel) for (let k = 0; k < p.tri.length; k += 3) sh.ext = Math.max(sh.ext, Math.abs(p.tri[k]), Math.abs(p.tri[k + 2])); sh.top = 0; for (const p of sh.prims) for (let k = 1; k < p.tri.length; k += 3) sh.top = Math.max(sh.top, p.tri[k]); }
        o.crumple = Object.assign({ ext: sh.ext, top: sh.top }, cr); }   // (debugCrumple: { k, seed, dx, dz } on every car, e.g. the car select)
      this.dynCar.fill(this, cars, ease, true);
      this.dynShadow.fill(this, race && this.dynCarSh ? draw : draw.concat(cars), ease, false);   // (crisp car shadows: the cars kept out of the sun's map)
      if (this.dynCarSh) this.dynCarSh.fill(this, race ? cars : [], ease, false);
      this.dynFlat.fill(this, flat, ease, true);
      this.bgDyn.fill(this, back, ease, true);
      // (in a race: clouds with depth, hires-clouds.js, for the game's flat ones, wherever it has any; off in the Effects menu: the game's)
      if (clouds.length) this.hasClouds = this.worldVer;
      const deep = race && FX.sky3d && this.r.capabilities.isWebGL2 && root.StuntsClouds && this.hasClouds === this.worldVer; if (deep && !this.clouds3 && !/[?&]noclouds3d\b/.test(Q)) this.clouds3 = new root.StuntsClouds(this.scene);
      if (this.clouds3) { this.clouds3.show(!!deep && this.cloudMat.visible); if (deep) this.clouds3.update(this.camPos, clk / 1000, this.domeMat.uniforms.horizon.value, this.cam); }
      this.cloudDyn.fill(this, race ? deep && this.clouds3 ? [] : this.cloudSky(clouds, cur) : clouds, ease, true);

      // ground, fog and sky from the original's sky picture (as drawn for the game frame's camera)
      const b = I[0], base = 16 + b * H.BUF;
      let L = I[base + 5], R = I[base + 6], Tt = I[base + 7], B = I[base + 8];
      // (a picture drawn again in a paused race, in the other look, marks no area as drawn: the last one stands)
      if (R > L) { this.lastBox = [L, R, Tt, B]; this.lastBox.gf = cur.gf; } else if (race && this.lastBox && cur.gf === this.lastBox.gf) [L, R, Tt, B] = this.lastBox;
      // (a race frame that marks no sky drawn, as the game sometimes leaves it: the last frame's sky, haze and horizon
      // stand, as they are; dropping them for that frame flashed the sky flat and the haze off)
      const keepSky = race && !(R > L) && this.skyShown;
      this.ground.visible = race; this.ground.scale.set(2 * HZ_R, 1, 2 * HZ_R);
      if (!race) this.cloudReg = null;
      if (keepSky) { this.dome.position.copy(this.camPos); this.ground.position.set(this.camPos.x, 0, this.camPos.z); }
      else {
        this.skyQuad.visible = false; this.dome.visible = false;
        for (const m of [...this.hd.values(), this.natMesh]) if (m) m.visible = false;
        this.bandOn = false; this.setDepth(null);
      }
      this.skyShown = race && (R > L || keepSky);
      if (race && R > L) {
        const frameView = new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromRotationMatrix(mirror(cur.R)))
          .multiply(new T.Matrix4().makeTranslation(-cur.cam[0], -cur.cam[1], cur.cam[2]));
        const fwd = new T.Vector3(0, 0, -1).applyMatrix4(new T.Matrix4().extractRotation(frameView).invert()); fwd.y = 0; fwd.normalize();
        const far = new T.Vector3(cur.cam[0], 0, -cur.cam[2]).addScaledVector(fwd, 1e7);
        const nF = far.clone().applyMatrix4(frameView).applyMatrix4(this.cam.projectionMatrix);
        const nN = far.clone().applyMatrix4(view).applyMatrix4(this.cam.projectionMatrix);
        const hy = Math.round((1 - nF.y) * 100), cut = hy - 1;
        const px = y => { y = Math.max(Tt, Math.min(B - 1, y)); const c = this.bgU8[b * 64000 + y * 320 + ((L + R) >> 1)]; return new T.Color(this.pal[c * 3] / 63, this.pal[c * 3 + 1] / 63, this.pal[c * 3 + 2] / 63).convertSRGBToLinear(); };
        // the sky picture down to just above its horizon, shifted to the eased camera
        // (the sky picture rebuilt and sent to the graphics chip only for a new game picture, area, horizon or palette, not every
        // display frame: 256 KB each time; issue 37)
        let ph = 0; for (let i = 0; i < 768; i += 5) ph = (ph * 31 + this.pal[i]) | 0;
        const skyKey = this.seq + ':' + b + ':' + L + ':' + R + ':' + Tt + ':' + B + ':' + cut + ':' + ph;
        if (skyKey !== this.skyKey) { this.skyKey = skyKey;
        const d = this.skyData, pal = this.pal;
        // the plain sky: in each column, from the top down, the colours of the picture's top row and other
        // bright sky blues (the lighter bands near the horizon), up to the first hill, building or tree
        const skyIs = new Uint8Array(256), top = b * 64000 + Math.max(0, Tt) * 320, cnt = new Uint16Array(256);
        for (let x = Math.max(0, L); x < Math.min(320, R); x++) { skyIs[this.bgU8[top + x]] = 1; cnt[this.bgU8[top + x]]++; }
        let sky = 0; for (let i = 1; i < 256; i++) if (cnt[i] > cnt[sky]) sky = i;
        for (let i = 0; i < 256; i++) { const r_ = pal[i * 3] / 63, g_ = pal[i * 3 + 1] / 63, b_ = pal[i * 3 + 2] / 63; if (b_ >= g_ * 0.95 && b_ > r_ + 0.12 && (r_ + g_ + b_) / 3 > 0.45) skyIs[i] = 1; }
        const y1 = Math.min(200, B, cut);
        // (the picture itself made only when the sky quad is drawn (below): the horizon's panorama or strip mostly covers it, and
        // it was worked out and thrown away a game frame)
        this.skyPaint = () => {
        d.fill(0);
        for (let x = Math.max(0, L); x < Math.min(320, R); x++) {
          let open = true;
          for (let y = Math.max(0, Tt); y < y1; y++) {
            const c = this.bgU8[b * 64000 + y * 320 + x], o = (199 - y) * 320 * 4 + x * 4;
            if (open && skyIs[c]) continue;
            if (open) for (let yy = Math.max(0, Tt); yy < y; yy++) { const q = (199 - yy) * 320 * 4 + x * 4; d[q] = pal[c * 3] * 255 / 63; d[q + 1] = pal[c * 3 + 1] * 255 / 63; d[q + 2] = pal[c * 3 + 2] * 255 / 63; }   // (no dark fringe when filtered)
            open = false;
            d[o] = pal[c * 3] * 255 / 63; d[o + 1] = pal[c * 3 + 1] * 255 / 63; d[o + 2] = pal[c * 3 + 2] * 255 / 63; d[o + 3] = 255;
          }
        }
        // the bottom row continued a little (the ground covers it): no filtered seam at the horizon
        for (let y = y1; y < Math.min(200, y1 + 3) && y1 > 0; y++) d.copyWithin((199 - y) * 1280, (199 - (y1 - 1)) * 1280, (200 - (y1 - 1)) * 1280);
        this.skyTex.needsUpdate = true; };
        // a clear day's sky: deep blue overhead, pale near the horizon (warmer when the track's sky is)
        const sc0 = new T.Color(pal[sky * 3] / 63, pal[sky * 3 + 1] / 63, pal[sky * 3 + 2] / 63), warm = Math.max(0, sc0.r - sc0.b);
        if (!OG || !this.domeEased || !this.fx.stood) {   // (a paused race drawn again keeps the sky it has: these are only eased from, below)
        this.domeMat.uniforms.zenith.value.setRGB(0.24 + warm * 0.3, 0.5, 0.88).convertSRGBToLinear();
        this.domeMat.uniforms.horizon.value.setRGB(0.78 + warm * 0.2, 0.88, 0.97).convertSRGBToLinear(); }
        this.skyIdx = sky; this.skySc0 = sc0; }
        const sky = this.skyIdx, sc0 = this.skySc0;
        this.dome.position.copy(this.camPos); this.dome.visible = true;
        this.skyQuad.position.set(nN.x - nF.x, nN.y - nF.y, 0); this.skyQuad.visible = true;
        for (const m of [...this.hd.values(), this.natMesh]) if (m) m.visible = false;
        if (this.natMesh) this.natMesh.visible = false;
        const hdImg = !this.noHD && this.horizonHD(this.forceScenery != null ? this.forceScenery : this.mem[(this.D << 4) + this.S.byte_46167] & 7);   // (forceScenery: for testing)
        this.stripOn = false;
        if (USE_STRIP && !hdImg && cur.sky && this.stripTex) {
          // the original's horizon, where the game drew it, moved with the eased camera at the original's rate
          // (1024 columns a turn), its foot on the far edge of the land
          const dx = (nN.x - nF.x) * 160 * k * (1024 / (2 * Math.PI)) / p9;
          this.horizonStrip(cur.sky.o - dx, fwd);
          this.skyCal = { o: cur.sky.o, a: Math.atan2(fwd.x, fwd.z) };   // (for checking the overview's mapping)
          this.skyQuad.visible = false;
        }
        const hd = this.stripOn ? null : hdImg || this.horizonNative();
        if (hd) {
          hd.visible = true; this.skyQuad.visible = false;
          // standing on the land at HZ_R, where the land has faded nearly into the haze (no strip of bare
          // haze between them when the camera is up high); the panorama runs the other way round from
          // three.js headings
          const s = HZ_R / 150000;
          hd.position.set(this.camPos.x, 0, this.camPos.z); hd.scale.set(-s, s, s);
        }
        // ground and fog colours, eased (no flashing when the sampled rows change)
        const g = hy > Tt && hy < B - 2 ? px(B - 1) : null, f = px(Math.max(Tt + 1, hy - 3));
        if (!this.fogC) { this.fogC = f.clone(); this.groundC = (g || f).clone(); }
        if (!this.fx.stood) { this.fogC.lerp(f, 0.08); if (g) this.groundC.lerp(g, 0.08); }
        // aerial haze: distant land and buildings fade to the sky's horizon colour, the backdrop picture too
        // (three.js mixes fog in after the sRGB conversion: its colour is given in sRGB)
        this.scene.fog.color.copy(this.domeMat.uniforms.horizon.value).multiplyScalar(0.92).convertLinearToSRGB();
        this.skyQuad.material.uniforms.haze.value.copy(this.scene.fog.color);
        for (const m of [...this.hd.values(), this.natMesh]) if (m) m.material.uniforms.haze.value.copy(this.skyQuad.material.uniforms.haze.value);
        if (this.natMesh) { const u = this.natMesh.material.uniforms; u.hazeAmt.value = 0.32; u.foot.value = 0.85; }   // (as made; the overview and the original look change them)
        this.groundMat.color.copy(this.groundC); this.hemi.groundColor.copy(this.groundC);
        this.ground.position.set(this.camPos.x, 0, this.camPos.z);
        this.scene.fog.near = 4000; this.scene.fog.far = 60000;
        if (OG) {
          // the original look: no haze, the game's ground colour, its sky colours (bands) and horizon
          this.scene.fog.near = 1e9; this.scene.fog.far = 2e9;
          const gc = this.groundColor(); this.groundMat.color.copy(gc); this.hemi.groundColor.copy(gc);
          { const g = gc.clone().convertLinearToSRGB(); this.stripMat.uniforms.below.value.set(g.r, g.g, g.b, this.stripOn ? 1 : 0); }
          // the sky: the game's own colours, its plain sky overhead and its lowest band at the horizon, on the dome
          // (fixed in the world: it tilts with the view); depth fades towards that band, subtly
          { const sb = cur.sky && cur.sky.bands && cur.sky.bands[cur.sky.yb] >= 0 ? cur.sky.bands[cur.sky.yb] : sky;
            const hc = new T.Color(pal[sb * 3] / 63, pal[sb * 3 + 1] / 63, pal[sb * 3 + 2] / 63);
            // (overhead: the sky colour deepened towards blue, for a gradient)
            // (eased, as the fog is: a frame whose colours come out otherwise does not flash the sky)
            const du = this.domeMat.uniforms, ez = !this.domeEased ? 1 : this.fx.stood ? 0 : 0.15; this.domeEased = true;
            du.horizon.value.lerp(hc.clone().lerp(new T.Color(1, 1, 1), 0.5).convertSRGBToLinear(), ez);
            du.mid.value.lerp(sc0.clone().convertSRGBToLinear(), ez);
            du.zenith.value.lerp(sc0.clone().lerp(new T.Color(0.05, 0.22, 0.75), 0.85).convertSRGBToLinear(), ez); du.useMid.value = 1;   // (a strong gradient: deep blue overhead)
            this.setDepth(hc, 4000, 30000, DEPTH_AMT);   // (the farthest scenery, as hazy as the horizon behind it)
            if (hd && hd === this.natMesh) { const u = hd.material.uniforms; u.haze.value.copy(hc); u.hazeAmt.value = DEPTH_AMT; u.foot.value = DEPTH_AMT; } }
          const sk = cur.sky;
          if (this.stripOn && sk && sk.bands) {
            if (this.bandFor !== sk) {
              this.bandFor = sk;
              for (let y = 0; y < 200; y++) { const v = sk.bands[y]; if (v < 0) continue; this.bandData.set([pal[v * 3] * 255 / 63, pal[v * 3 + 1] * 255 / 63, pal[v * 3 + 2] * 255 / 63, 255], y * 4); }
              this.bandTex.needsUpdate = true;
            }
            const u = this.bandMat.uniforms; u.yb.value = sk.yb; u.tt.value = sk.tt; u.bottom.value = this.stripMat.uniforms.bottom.value;
            this.bandOn = true;
          }
        }
      } else if (!keepSky) { this.scene.fog.near = 1e9; this.scene.fog.far = 2e9; }

      // car select: the turntable is a picture, so a shadow-only disc under the car's wheels (turning with it)
      // catches the car's shadow; the sun is then mostly above the turntable
      this.stageUp = null;
      if (!race && cars.length) {
        const o = cars[0], M = ease(o), sh = this.shape(o.ptr, o.paint), bb = sh.bb;
        // (under the middle of the car and its shadow, which falls to the back and right of it, by the sun's slant below and half the car's height: round
        // the car's own middle a long one's end threw it into the rim, where it melted away)
        const Rr = 0.68 * Math.max(bb[3] - bb[0], bb[5] - bb[2]), foot = this.footOf(sh);
        const m = new T.Matrix4().set(M[0], M[1], M[2], M[3], M[4], M[5], M[6], M[7], M[8], M[9], M[10], M[11], 0, 0, 0, 1), up = this.stageUp = new T.Vector3(M[1], M[5], M[9]).normalize();
        const off = new T.Vector3(0.38, 0, -0.22).multiplyScalar((bb[4] - foot) * Math.hypot(M[1], M[5], M[9]) / 1.8); off.addScaledVector(up, -off.dot(up));
        this.stage.matrix.makeTranslation(off.x, off.y, off.z).multiply(m).multiply(new T.Matrix4().makeTranslation((bb[0] + bb[3]) / 2, foot, -(bb[2] + bb[5]) / 2)).multiply(new T.Matrix4().makeScale(Rr, 1, Rr));
        this.stage.matrixWorldNeedsUpdate = true;
        this.stage.visible = true;
        this.stageR = Rr * 1.459 * Math.hypot(M[0], M[4], M[8]);   // (the shadow map's reach)
        this.carPicture(o.ptr);
      } else { this.stage.visible = false; CARPIC.on.value = 0; this.carPicCar = null; }

      // sun: from the upper left behind the camera's usual view, shadows around what is in front of it
      const fwd = new T.Vector3(0, 0, -1).applyMatrix4(new T.Matrix4().extractRotation(camWorld));
      let focus;
      if (race) focus = this.camPos.clone().addScaledVector(fwd.setY(0).normalize(), 4500);   // (the shadows reach further ahead: they came into view, fading in, closer than the scenery)
      else { focus = new T.Vector3(); for (const o of cars) focus.add(new T.Vector3(o.Wm[3], o.Wm[7], o.Wm[11])); focus.divideScalar(Math.max(1, cars.length)); }
      // (car select: mostly overhead the turntable, a little from the left and the front)
      // (the baked light's mode: the sun lower, about 30 degrees up (?sunel=), its shadows near three times as long)
      const low = race && this.giOn && this.giAvail !== false, el = +((/[?&]sunel=([\d.]+)/.exec(root.location.search) || [])[1] || 30);
      const hr = race && LIT && LEAN && !low ? LIT : null; if (LIT) LIT.frame(this, !!hr); if (!hr && this.farAt) this.farFree();   // (the light by the hour, hires-light.js)
      if (hr) root.StuntsWeather.frame(this, clk, now);
      const sunDir = hr ? hr.dir.clone() : low ? new T.Vector3(-0.36, 0.538 * Math.tan(el * Math.PI / 180), 0.4).normalize() : race || !this.stageUp ? new T.Vector3(-0.36, 0.84, 0.4).normalize()
        : this.stageUp.clone().multiplyScalar(0.9).add(new T.Vector3(-0.38, 0, 0.22)).normalize();
      const ext = race ? 7000 : Math.ceil((this.stageR || 900) * 1.1), sc = this.sun.shadow.camera;
      // (a race: faded out by 7000 from the camera, inside the map's own edge fade everywhere in view, even along the picture's
      // sides; far enough off that a shadow coming into reach doesn't catch the eye)
      if (hr) SH_FADE.value.set(20000, 34000); else if (race) SH_FADE.value.set(5000, 7000); else SH_FADE.value.set(1e9, 2e9);
      this.sun.shadow.bias = -0.00012 * 4000 / ext;   // (the same offset on the ground whatever the map's reach)
      // (along the surface's normal, 0.7 of the map's texel: a smaller map's texels are larger, and with the offset made for
      // an 8192 map a wall shadowed itself in streaks; issue 37)
      this.sun.shadow.normalBias = Math.max(NB, 0.7 * 2 * ext / this.sun.shadow.mapSize.x);
      // keep the shadow map's texels fixed on the ground while the camera moves (no shimmering edges)
      // (the shadow camera's own axes: DirectionalLightShadow looks at the target with up = sun.up, and Matrix4.lookAt
      // takes x = up × z, y = z × x, z = towards the light)
      // (in a race: in steps of 32 texels, so the map need not be drawn again each time the camera moves, see below)
      const tx = 2 * ext / this.sun.shadow.mapSize.x * (race ? 32 : 1), ax = new T.Vector3().crossVectors(this.sun.up, sunDir).normalize(), ay = new T.Vector3().crossVectors(sunDir, ax);
      SUN_DIR.value.copy(sunDir);
      const fx = Math.round(focus.dot(ax) / tx) * tx, fy = Math.round(focus.dot(ay) / tx) * tx, fz = focus.dot(sunDir);
      focus = ax.multiplyScalar(fx).add(ay.multiplyScalar(fy)).addScaledVector(sunDir, fz);
      // The scenery's two shadow maps, the near one and the far one, take turns, one a picture (the original look in a race). What they
      // show stands still in the world, so a map drawn for the last picture is as right for this one, each kept with the place it was
      // drawn for; both were drawn every picture. Not now and then, as the camera needs it: that made most pictures light and the odd
      // one heavy, and the motion lurched (issue 37). Both at once only when the view jumps (another camera, a new race)
      const H_ = this.shHeld, jump = !H_ || !race || !LEAN || !this.sun.shadow.map || H_.world !== this.worldVer || H_.p.distanceTo(this.camPos) > 400 || H_.f.dot(fwd) < 0.9;
      // (drawn at every refresh of a fast screen, each second picture draws neither: as many maps a second as at half the rate)
      const turn = this.shTurn = jump ? 2 : this.everyRefresh ? { 0: 3, 3: 1, 1: 4, 4: 0, 2: 4 }[this.shTurn] : this.shTurn === 0 ? 1 : 0;   // (0 the sun's, 1 the near one, 2 both, 3 and 4 none)
      this.shHeld = race ? { p: this.camPos.clone(), f: fwd.clone(), world: this.worldVer } : null;
      if (hr) { this.farSun(hr); const w = this.rw(this.S.skybox_wat_color) & 255, p = this.pal; REFL.waterC.value.setRGB(...lin([p[w * 3] / 63, p[w * 3 + 1] / 63, p[w * 3 + 2] / 63])); }   // (water known by its colour, with or without a mirror picture)
      else if (turn === 0 || turn === 2) { this.sun.target.position.copy(focus); this.sun.position.copy(focus).addScaledVector(sunDir, 3 * ext); }
      if (!hr && sc.right !== ext) { sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.near = ext * 1.2; sc.far = ext * 4.8; sc.updateProjectionMatrix(); }
      SH_RANGE.value = sc.far - sc.near;
      if (SH_HW && this.sun.shadow.map && !this.sun.shadow.map.shCol !== !low) this.shFree(this.sun);   // (its depths read plainly only in the baked light's mode: made anew with or without its colour picture, see shadowHw)
      GI_U.giSoft.value = low ? 1 : 0; GI_U.giTexW.value = 2 * ext / this.sun.shadow.mapSize.x;
      this.sun.target.updateMatrixWorld(); this.sun.updateMatrixWorld();
      // (drawn every picture, as the near map and the cars' are: drawn only now and then, most pictures were light and the odd one
      // heavy, and the motion lurched; at 2048 the steady cost is the smoother one, issue 37)
      const sh = this.sun.shadow; sh.autoUpdate = !hr && turn === 2; if (!hr && turn !== 2) sh.needsUpdate = turn === 0;
      this.slot = true;   // (one timed redraw a frame: the car's reflections, see takeSlot)
      // (the browser wipes the shown picture by itself at the first thing drawn for the next, in the middle of whatever that is, and puts it away:
      // done here before anything else and let go of at once. drop: what of the picture need not be kept)
      const gl = this.r.getContext(), drop = (...a) => { if (gl.invalidateFramebuffer) gl.invalidateFramebuffer(gl.FRAMEBUFFER, a); }; this.r.clear(); drop(gl.COLOR, gl.DEPTH, gl.STENCIL);
      if (this.carSuns && !this.ogHide) { this.carSunsAt(race, cars, ease, sunDir); if (turn === 1 || turn === 2) this.nearSunAt(race, fwd, sunDir); }
      { LOOK.water.value = race && FX.waves ? 1 : 0; LOOK.t.value = clk / 1000 % 3600;
        // (how far the camera went since the last picture, evened out; none at a cut, kept in a paused race, gone once the car has come to rest)
        const c = this.camPos, w = this.panWas || (this.panWas = c.clone()), x = Math.abs(c.x - w.x), z = Math.abs(c.z - w.z), p = LOOK.pan.value; w.copy(c);
        this.panStill = x + z > 0 || this.fx.still ? 0 : (this.panStill || 0) + 1;
        if (x + z > 100) p.set(0, 0); else if (x + z > 0 || this.panStill > 12) { p.x += (x - p.x) * 0.25; p.y += (z - p.y) * 0.25; } }
      this.explosions(clk, race, camWorld);
      this.tyreMarks(race, cars, ease);
      this.contactShadows(race, cars, ease);
      if (LIT && !this.ogHide) {
        const o = race && cars.find(c => this.carIdx && this.carIdx.get(c.ptr) === 2), was = this.mirWas; this.mirWas = false;
        // (the headlights' picture: in turns with the water's mirror picture where there is one, else in the pictures that draw no shadow map, so no picture is much heavier than the next)
        LIT.lights(this, o ? ease(o) : null, race && !o && inCar && !this.debugCam, fwd, this.r.shadowMap.enabled ? turn === 2 || was || !REFL.on.value && (this.everyRefresh ? turn > 2 : turn === 0) : (this.headT = !this.headT)); LIT.sky(this);
      }
      this.ghostLap(race, cars, cur, prev, a);
      if (this.grass) for (const g of this.grass) g.update(this, this.camPos, this.groundMat.color, this.sun, this.hemi, this.scene.fog, clk, race);
      const solidBg = race && LEAN && !this.ogHide;   // (a race's picture is solid from the start, and nothing in it writes otherwise: see opaque)
      // (the picture itself is wiped only as it is drawn, after the mirrors and the shadow maps, and then drawn in one go: a chip that works in
      // tiles puts all of it away, every dot four times over with its depth, each time it is left for another, and fetches it back after)
      const wipe = () => { const b = this.r.state.buffers; b.color.setMask(true); b.depth.setMask(true); this.r.setClearColor(0x000000, solidBg ? 1 : 0); this.r.clear(); this.r.setClearColor(0x000000, 0); }; this.r.autoClear = false;
      this.ogGhost = null;
      if (this.ogHide) { wipe(); this.ogGhostDraw(); return true; }   // (OG mode in a race: the 3D layers are invisible, so nothing is drawn: no shadows, reflections or passes; the ghost alone, for the page)
      // (the water's reflection, the whole scene drawn again: every other frame, the last one standing between)
      // (the sun's map is made in the picture itself, after this: with none yet, the first picture after an hour is chosen or left, no mirror)
      if (race && REFL_ON && FX.refl && fxLow() < 1 && (!this.r.shadowMap.enabled || this.sun.shadow.map) && this.waterInView()) { if ((this.reflN = (this.reflN || 0) + 1) % 2 || !REFL.on.value || this.reflFor !== 'race') { this.reflect(); this.reflFor = 'race'; } } else REFL.on.value = 0;
      { const W = root.StuntsWeather, on = !!hr && W.wet && REFL_ON && FX.road && fxLow() < 1 && (!this.r.shadowMap.enabled || !!this.sun.shadow.map); if (on) this.reflect(W); W.U.weRoad.value = on ? 1 : 0; if (!on) W.U.weSoft.value = 0; }   // (the roads: a picture of their own, with little in it)
      this.roofsAt([this.camPos || new T.Vector3(), ...CAR_P.value.filter(c => c.w > 0.5)], 0.5);
      this.tunnelShadows(race, cars, ease);   // (after the roofs above: this track's, this frame's)
      CARENV.on.value = 0;   // (cars: a lacquer of fixed light strips now, no reflection of what is round them; see carReflect)
      if (TOD) {   // (the time-of-day mockup: the sky's own colours)
        const du = this.domeMat.uniforms; du.useMid.value = 0;
        if (TOD === 'dusk') { du.zenith.value.setRGB(0.16, 0.12, 0.42).convertSRGBToLinear(); du.horizon.value.setRGB(1.0, 0.55, 0.28).convertSRGBToLinear(); }
        else { du.zenith.value.setRGB(0.01, 0.02, 0.07).convertSRGBToLinear(); du.horizon.value.setRGB(0.06, 0.1, 0.24).convertSRGBToLinear(); }
      }
      if (this.dome.visible) this.domeMat.uniforms.sunDir.value.copy(this.sun.position).sub(this.sun.target.position).normalize();
      if (this.skyQuad.visible && this.skyPaint) { this.skyPaint(); this.skyPaint = null; }
      // (the sky, only as far down as it can be seen: below the land's far edge the ground covers all of it, and half a picture of sky
      // was painted for nothing, three layers deep)
      const st = race ? root.stuntsStereo | 0 : 0;   // (V: 3D for glasses, in a race: 1 red and cyan, 2 side by side; main.js)
      const sky = () => {
        const cut = race && LEAN ? this.skyBottom() : -1, half = this.r.getScissorTest() && this.r.getScissor(new T.Vector4());   // (half: an eye's, side by side)
        if (cut > -1) { const z = this.r.getSize(new T.Vector2()), y = Math.max(0, Math.floor((cut + 1) / 2 * z.y) - 2); this.r.setScissor(half ? half.x : 0, y, half ? half.z : z.x + 2, z.y - y + 2); this.r.setScissorTest(true); }   // (past the edges: scaled and rounded down, it stopped a row short of the top)
        if (this.dome.visible) this.r.render(this.domeScene, this.cam);
        if (this.skyQuad.visible) this.r.render(this.skyScene, this.skyCam);
        if (this.bandOn) this.r.render(this.bandScene, this.skyCam);
        if (this.stripOn) this.r.render(this.stripScene, this.skyCam);
        if (half) this.r.setScissor(half); else if (cut > -1) this.r.setScissorTest(false);
      };
      this.giFrame();
      if (st) { wipe(); this.stereo(st, () => { sky(); this.r.render(this.scene, this.cam); }); }
      // (three.js makes the shadow maps that are due once it has begun the scene: the sky right after them, not before)
      else { const sm = this.r.shadowMap, maps = sm.render; sm.render = (...a) => { sm.render = maps; maps(...a); wipe(); sky(); }; try { this.r.render(this.scene, this.cam); } finally { sm.render = maps; } }
      // (the baked light's fine detail, while it is on: the screen's own ambient occlusion over it, for what the volume is
      // too coarse to see: a tree's foot, a kerb, the eaves of a roof)
      const giAO = GI_U.giOn.value > 0.5 && root.StuntsAO ? this.giAO || (this.giAO = new root.StuntsAO(this.r, { radius: +((/[?&]aor=([\d.]+)/.exec(root.location.search) || [])[1] || 16), strength: 0.55 })) : null;
      if (race && !st && (this.aoPass || giAO)) (this.aoPass || giAO).render(this.scene, this.cam, [this.dynShadow.mesh, this.dynCar.mesh, this.cloudDyn.mesh, this.bgDyn.mesh, this.stage].concat(this.grass ? this.grass.map(g => g.mesh) : [], this.blobs || []));
      if (race && !solidBg) this.opaque();
      drop(gl.DEPTH, gl.STENCIL);   // (its depths, four a dot, were kept for nothing)
      return true;
    }

    // Where the game drew its horizon sprites in the frame just published: the panorama column at game x 0,
    // found by matching the panorama's bottom rows against the game's own sky picture (exact, whatever the
    // camera). null if the sprites are not in the picture.
    matchSky() {
      try { this.horizonNative(); } catch (_) { return null; }
      const P = this.natIdx, NH = this.natH, I = this.I, b = I[0], base = 16 + b * H.BUF;
      if (!P) return null;
      const L = Math.max(0, I[base + 5]), R = Math.min(320, I[base + 6]), Tt = Math.max(0, I[base + 7]), B = Math.min(200, I[base + 8]);
      if (R - L < 32 || B - Tt < 8) return null;
      const bg = this.bgU8, o0 = b * 64000, grd = this.rw(this.S.skybox_grd_color) & 255;
      // the sprites' bottom row: in most columns, the first row above the ground fill
      const cnt = new Map();
      for (let x = L; x < R; x += 3) { let y = B - 1; while (y > Tt && bg[o0 + y * 320 + x] === grd) y--; if (y < B - 1) cnt.set(y, (cnt.get(y) || 0) + 1); }
      let yb = -1, bc = 0; for (const [y, c] of cnt) if (c > bc) { bc = c; yb = y; }
      if (yb < 0) return null;
      const rows = [0, 2, 4, 7].filter(d => yb - d >= Tt && NH - 1 - d >= 0);
      // (near the last frame's place first: the horizon moves a little a frame as the camera turns, and all 1024 places, four
      // rows of 160 pixels each, were some 650,000 comparisons a game frame on the page's own thread, a phone's real cost;
      // all of them only when nothing near matches well)
      // (off: how many may be off. One more, and the place is out: no better than one known already)
      const all = rows.length * Math.ceil((R - L) / 2), score = (o, off) => { let n = 0; for (const d of rows) { const pr = (NH - 1 - d) * 1024, gr = o0 + (yb - d) * 320; for (let x = L; x < R; x += 2) if (P[pr + ((o + x) & 1023)] !== bg[gr + x] && ++n > off) return -1; } return all - n; };
      const total = o => { let t = 0; for (const d of rows) { const pr = (NH - 1 - d) * 1024; for (let x = L; x < R; x += 2) if (P[pr + ((o + x) & 1023)] >= 0) t++; } return t; };
      let best = 0, bs = -1, tot = 0;
      if (this.skyBest != null) {
        const was = score(this.skyBest, all);   // (the last place itself: the first one as good or better is the one)
        for (let k = -40; k <= 40; k++) { const o = (this.skyBest + k + 1024) & 1023, sc = score(o, all - Math.max(was, bs + 1)); if (sc > bs) { bs = sc; best = o; } }
        tot = total(best);
        if (!(tot > 40 && bs > tot * 0.9)) bs = -1;
      }
      if (bs < 0) { for (let o = 0; o < 1024; o++) { const sc = score(o, all - bs - 1); if (sc > bs) { bs = sc; best = o; } } tot = total(best); }
      if (!(tot > 40 && bs > tot * 0.7)) { this.skyBest = null; return null; }
      this.skyBest = best;
      // the sky's colour on each row (its bands), where neither sprite covers it
      const bands = new Int16Array(200).fill(-1), M = this.natSky, c = new Uint16Array(256);
      for (let y = Tt; y <= yb; y++) {
        const pr = NH - 1 - (yb - y); c.fill(0); let top = -1;
        for (let x = L; x < R; x++) if (pr < 0 || M[pr * 1024 + ((best + x) & 1023)]) { const v = bg[o0 + y * 320 + x]; if (++c[v] > (top < 0 ? 0 : c[top])) top = v; }
        bands[y] = top >= 0 ? top : y > Tt ? bands[y - 1] : -1;
      }
      for (let y = yb; y >= Tt; y--) if (bands[y] < 0 && y < yb) bands[y] = bands[y + 1];
      return { o: best, yb, tt: Tt, bands };
    }

    // sets the horizon strip up: panorama column o at game x 0, its foot where the land ends ahead (fwd: the
    // horizontal view direction), as seen through this.cam
    horizonStrip(o, fwd) {
      const R_ = this.ground.scale.x / 2, e = this.camPos.clone().addScaledVector(fwd, R_).setY(0).project(this.cam);
      const u = this.stripMat.uniforms;
      u.map.value = this.stripTex; u.NH.value = this.natH; u.k.value = this.wide || 1;
      u.o.value = ((o % 1024) + 1024) % 1024; u.bottom.value = (1 - e.y) * 100;
      if (OG) { const g = this.groundMat.color.clone().convertLinearToSRGB(); u.below.value.set(g.r, g.g, g.b, 1); } else u.below.value.set(0, 0, 0, 0);
      this.stripOn = true;
    }

    // the car's reflections: a small cube map of the scene round the player's car (10 times a second), the sky
    // its background
    carReflect(cars, ease) {
      const o = cars.find(c => this.carIdx && this.carIdx.get(c.ptr) === 2);
      if (!o) { CARENV.on.value = 0; return; }
      if (!this.cubeRT) {
        this.cubeRT = new T.WebGLCubeRenderTarget(128, { generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
        this.cubeCam = new T.CubeCamera(20, 80000, this.cubeRT); this.cubeN = 0;
      }
      CARENV.sky.value.copy(this.domeMat.uniforms.horizon.value);
      if (performance.now() - (this.cubeAt || 0) > 100 && this.takeSlot()) { this.cubeAt = performance.now();   // (the car's reflections: 10 times a second, not every third display frame)
        const M = ease(o), hide = [this.dynCar.mesh, this.dynShadow.mesh, this.stage], vis = hide.map(m => m.visible);
        hide.forEach(m => { m.visible = false; });
        this.cubeCam.position.set(M[3], M[7] + 12, M[11]); this.cubeCam.updateMatrixWorld();
        const bg = this.scene.background, sm = this.r.shadowMap.autoUpdate;
        this.scene.background = this.domeMat.uniforms.horizon.value; this.r.shadowMap.autoUpdate = false; CARENV.on.value = 0;
        this.cubeCam.update(this.r, this.scene);
        this.scene.background = bg; this.r.shadowMap.autoUpdate = sm;
        hide.forEach((m, i) => { m.visible = vis[i]; });
      }
      CARENV.tex.value = this.cubeRT.texture; CARENV.on.value = 1;
    }

    // the water reflection: the scene (and the sky dome) from the camera mirrored in the water's level, at half
    // resolution, above that level only; the ground (in the plane itself) left out
    // Whether any water the reflection would show on is in view: the reflection is the whole scene drawn a
    // second time, so it is left out when none is. The water: the faces of the track's pieces the shader picks
    // (the water colour, or a clear blue, lying flat at the water's level), as world boxes per piece, found
    // once per track; then each frame, those boxes against the camera's view. (Without the track's pieces,
    // none known: always drawn, as before.)
    waterInView() {
      const lv = 0.5, wc = this.rw(this.S.skybox_wat_color) & 255, p = this.pal;
      if (!this.statics.children.length) return true;
      if (!this.water || this.water.wc !== wc) {
        const w = lin([p[wc * 3] / 63, p[wc * 3 + 1] / 63, p[wc * 3 + 2] / 63]), boxes = [], M = new T.Matrix4();
        for (const im of this.statics.children) {
          const g = im.geometry, P = g.attributes.position.array, C = g.attributes.color.array, local = new T.Box3();
          for (let v = 0; v + 2 < P.length / 3; v += 3) {   // (triangles, not indexed)
            const r = C[v * 3], gg = C[v * 3 + 1], b = C[v * 3 + 2];
            if (!(Math.hypot(r - w[0], gg - w[1], b - w[2]) < 0.02 || (b > r + 0.25 && b > gg + 0.05))) continue;
            const y0 = P[v * 3 + 1], y1 = P[v * 3 + 4], y2 = P[v * 3 + 7];
            if (Math.max(y0, y1, y2) - Math.min(y0, y1, y2) > 1) continue;   // (not lying flat)
            for (let k = 0; k < 3; k++) local.expandByPoint(new T.Vector3(P[(v + k) * 3], P[(v + k) * 3 + 1], P[(v + k) * 3 + 2]));
          }
          if (local.isEmpty()) continue;
          for (let j = 0; j < im.count; j++) {
            im.getMatrixAt(j, M);
            const bx = local.clone().applyMatrix4(M);
            if (bx.min.y < lv + 6 && bx.max.y > lv - 6) boxes.push(bx.expandByScalar(2));
          }
        }
        this.water = { wc, boxes, fr: new T.Frustum(), pm: new T.Matrix4() };
      }
      const X = this.water;
      if (!X.boxes.length) return false;
      X.fr.setFromProjectionMatrix(X.pm.multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse));
      return X.boxes.some(b => X.fr.intersectsBox(b));
    }

    // W (hires-weather.js), for the roads, wet or dry: only what stands near, and what moves, into a picture of its own; drawn every time, as it is
    // little: from an old one the car's image would lag behind the car
    reflect(W) {
      if (LIT && LIT.on && this.r.shadowMap.enabled && !this.sun.shadow.map) return;   // (a race's first picture, or another light's: its shadow map comes with the picture itself, and the shaders can't be drawn without one)
      const r = this.r, sz = r.getDrawingBufferSize(new T.Vector2()), q = W ? Math.min(0.5, Math.sqrt((W.WX[W.name].wet ? 1.3e6 : 0.65e6) / (sz.x * sz.y))) : 0.5, w = Math.max(1, Math.floor(sz.x * q)), h = Math.max(1, Math.floor(sz.y * q));   // (half the picture's width and height: with the picture at about a million pixels, a quarter million. The roads' no finer than for a picture of 5.2 million, however sharp the picture itself, and half of that on a dry road, a hint only)
      if (this.reflRT && (this.reflRT.texture.encoding === T.sRGBEncoding) !== !!LIT) { this.reflRT.dispose(); this.reflRT = null; }
      if (!this.reflRT) { this.reflRT = new T.WebGLRenderTarget(w, h, { depthBuffer: true }); if (LIT) this.reflRT.texture.encoding = T.sRGBEncoding; }   // (by the hour: kept in the screen's own steps, no bands in the dark)
      if (W && !this.roadRT) { this.roadRT = new T.WebGLMultisampleRenderTarget(w, h, { depthBuffer: true }); this.roadRT.texture.encoding = T.sRGBEncoding; }   // (its edges smoothed: at half size they stood in steps)
      const RT = W ? this.roadRT : this.reflRT; if (RT.width !== w || RT.height !== h) RT.setSize(w, h);
      const wc = this.rw(this.S.skybox_wat_color) & 255, p = this.pal, lv = 0.5;
      REFL.waterC.value.setRGB(...lin([p[wc * 3] / 63, p[wc * 3 + 1] / 63, p[wc * 3 + 2] / 63]));
      const cam = this.reflCam || (this.reflCam = new T.Camera());
      cam.matrixAutoUpdate = false; cam.far = this.cam.far; cam.near = this.cam.near;   // (the log depth buffer takes its scale from far)
      cam.projectionMatrix.copy(this.cam.projectionMatrix); cam.projectionMatrixInverse.copy(this.cam.projectionMatrixInverse);
      const mirror = new T.Matrix4().makeTranslation(0, lv, 0).multiply(new T.Matrix4().makeScale(1, -1, 1)).multiply(new T.Matrix4().makeTranslation(0, -lv, 0));
      cam.matrixWorld.copy(mirror).multiply(this.cam.matrixWorld); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
      const on = REFL.on.value, tex = REFL.tex.value; REFL.on.value = 0; REFL.tex.value = null;   // (not bound while it is drawn into)
      if (W) {   // (nothing further than its picture shows; in 3D a little wider than the screen, for either eye)
        const P = cam.projectionMatrix.elements, n = P[14] / (P[10] - 1), f = 2200; P[10] = -(f + n) / (f - n); P[14] = -2 * f * n / (f - n); if (root.stuntsStereo) { P[0] *= 0.94; P[8] *= 0.94; } cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
        // (where a place on the road is in it: the mirrored camera sees what lies in the mirror itself where the real one does)
        W.U.weRoadM.value.makeScale(0.5, 0.5, 1).setPosition(0.5, 0.5, 0).multiply(cam.projectionMatrix).multiply(this.cam.matrixWorldInverse); W.U.weRoad.value = 0; W.U.tRoad.value = null; W.U.weMir.value = 1;
      }
      const near = W && [this.statics, this.dyn.mesh, this.dynCar.mesh, this.ghostBuf && this.ghostBuf.mesh], land = o => { const g = o.userData; return g.land != null ? g.land : (g.land = this.isTerrain(g.hi) || this.isHillRoad(g.hi)); };   // (the land's own slopes: never, they would paint the road the colour of grass. Nor, in either mirror, what lies flat on the ground: the water's level cuts it off, every dot of it, after it was worked out)
      const hide = W ? this.scene.children.filter(o => o.visible && !o.isLight && !near.includes(o)).concat(this.statics.children.filter(o => o.userData.low || land(o))) : [this.ground, this.stage, this.dynShadow.mesh, ...this.statics.children.filter(o => o.userData.low)], vis = hide.map(o => o.visible);
      hide.forEach(o => { o.visible = false; });
      const prevT = r.getRenderTarget(), sm = r.shadowMap.autoUpdate; if (W) RT.depthBuffer = true;
      r.setRenderTarget(RT); r.clear(); if (W) RT.depthBuffer = false;   // (its depths are not asked for after: false as the samples are made one, or three.js has the chip do them too)
      // (by the hour the water works the sky out itself: see-through here, so its place is known)
      const lit = LIT && LIT.on, dv = this.dome.visible; if (lit) { this.dome.visible = false; LIT.sky(this); }
      if (dv && !W) r.render(this.domeScene, cam);
      this.dome.visible = dv; if (lit) LIT.sky(this);
      // (the one clipping plane kept on for good, clipping nothing but here: switched on and off, every material took another
      // shader program twice each time, issue 37)
      CLIP.constant = -lv;
      r.shadowMap.autoUpdate = false;
      // (the original look's shader: a copy of each material that cuts at the water, only for this picture. The plane above, always
      // on, had every pixel of every picture asked whether to leave it out, and a chip can't skip hidden pixels that way)
      const sw = [];
      if (LEAN) {
        REFL.level.value = lv;
        const twin = m => { const t = m.userData && m.userData.refl; if (!t) return m; t.visible = m.visible; return t; }, put = o => { const m = o.material; if (!m) return; const t = Array.isArray(m) ? (m.forEach(twin), m.reflPair || (m.reflPair = m.map(twin))) : twin(m); if (t !== m) { sw.push(o, m); o.material = t; } };
        for (const o of this.statics.children) put(o);
        for (const o of this.scene.children) if (o.visible) put(o);
        if (this.marks && this.marks.mesh.visible) { this.marks.mesh.visible = false; sw.push(this.marks.mesh, null); }   // (they lie on the ground, which isn't in the mirror)
      }
      if (W && LEAN) this.ready('road', this.scene, cam, [this.statics.children[0], ...near.slice(1)].map(o => [o, o && [].concat(o.material).map(m => m.userData.refl || m)]));
      r.render(this.scene, cam);
      for (let i = 0; i < sw.length; i += 2) if (sw[i + 1]) sw[i].material = sw[i + 1]; else sw[i].visible = true;
      CLIP.constant = 1e9; r.shadowMap.autoUpdate = sm; r.setRenderTarget(prevT);
      hide.forEach((o, i) => { o.visible = vis[i]; });
      if (W) { W.U.weMir.value = 0; W.U.tRoad.value = RT.texture; REFL.on.value = on; REFL.tex.value = tex; W.soft(this, cam); return; }
      this.mirWas = true; REFL.tex.value = this.reflRT.texture; REFL.res.value.copy(sz); REFL.level.value = lv; REFL.on.value = /[?&]reflall/.test(root.location.search) ? 2 : 1;
    }

    // the original look's depth shading: towards colour c (sRGB) from distance near to far, at most amt
    // (null: none); the horizon strip, at the far end, the most
    setDepth(c, near, far, amt) {
      if (!c || !OG) { DEPTH.amt.value = 0; this.stripMat.uniforms.haze.value.set(0, 0, 0, 0); return; }
      DEPTH.c.value.copy(c).convertSRGBToLinear(); DEPTH.near.value = near; DEPTH.far.value = far; DEPTH.amt.value = amt;
      this.stripMat.uniforms.haze.value.set(c.r, c.g, c.b, amt);
    }

    // a car's front wheels' angle (shape space, radians): the game turns them by half its steering angle
    // (car_steeringAngle, 1024 a turn); shown STEER_SHOW times that, eased between game frames, in the
    // direction the game's own vertices turn them
    steerOf(o, p) {
      const ci = this.carIdx && this.carIdx.get(o.ptr);
      if (ci == null || !this.raceView) return 0;
      // (the game's own vertices turn the wheel the opposite way to car_steeringAngle's sign, every car: measured,
      // e.g. the Indy and the Countach steering left and right; fixed, not learned, so the first race is right too)
      const a = (this.steerS && this.steerS[ci]) || 0;
      return Math.max(-STEER_MAX, Math.min(STEER_MAX, -a * STEER_SHOW));
    }

    // What the wheels throw up: off the road, chips of the ground's own colour; sliding on the road, pale smoke. Flat triangles, as the
    // explosions'. From each car's rear wheels, where the game has them (car_whlWorldCrds1), by its speed and what each stands on
    wheelDust(X, dt, rnd) {
      const D = this.D << 4, s16 = v => (v << 16) >> 16, gc = this.groundMat.color, soil = [gc.r * 0.55 + 0.1, gc.g * 0.5 + 0.045, gc.b * 0.5 + 0.012], turf = [gc.r * 1.5, gc.g * 1.5, gc.b * 1.2], DIRT = [[0.42, 0.24, 0.12], [0.52, 0.31, 0.16], [0.62, 0.39, 0.22]].map(lin), ICE = [[0.72, 0.86, 0.94], [0.82, 0.92, 0.97], [0.92, 0.97, 1]].map(lin), SM = [[0.5, 0.5, 0.52], [0.6, 0.6, 0.62], [0.7, 0.7, 0.72]].map(lin);
      for (const ci of [2, 3]) {
        if (ci === 3 && !this.mem[D + this.S.gameconfig + 6]) continue;
        const st = this.S.state + 0x152 + (ci - 2) * this.O.car, at = o => D + ((st + this.O.cs(o)) & 0xFFFF);
        const mph = (this.mem[at(0x2C)] | this.mem[at(0x2C) + 1] << 8) / 256, slide = this.mem[at(0xC7)], crashed = this.mem[at(0xC9)];
        if (mph < 12 || crashed) continue;
        const c = this.cur.st && this.cur.st[ci - 2]; if (!c) continue;
        const fx = c[2], fz = c[10], dir = Math.hypot(fx, fz) || 1;   // (the car's own axis along its length)
        // (the wheels' places in the game now, set back by as much as the car is drawn behind it: the view plays a little late)
        const rl = o => { const a = at(o); return (this.mem[a] | (this.mem[a + 1] << 8) | (this.mem[a + 2] << 16) | (this.mem[a + 3] << 24)) / 64; }, q = this.prev && this.prev.st && this.prev.st[ci - 2], e = q ? this.easeA : 1;
        const back = [[3, 0, 1], [7, 4, 1], [11, 8, -1]].map(([i, o, s]) => (q ? q.raw[i] + (c.raw[i] - q.raw[i]) * e : c.raw[i]) - s * rl(o)); back[1] -= ROAD_Y;
        const w = [0, 1, 2, 3].map(k => { const a = st + this.O.cs(0x74) + k * 6; return [s16(this.rw(a)) + back[0], s16(this.rw(a + 2)) + back[1], -s16(this.rw(a + 4)) + back[2]]; });
        const along = w.map(p => (p[0] - back[0] - rl(0)) * fx + (p[2] - back[2] + rl(8)) * fz), v0 = this.dustV || (this.dustV = {}), was = v0[ci]; v0[ci] = [c[3], c[7], c[11]];
        const go = was ? Math.sign((c[3] - was[0]) * fx + (c[11] - was[2]) * fz) || v0['s' + ci] || 1 : 1; v0['s' + ci] = go;
        for (let k = 0; k < 4; k++) {
          if (along[k] * go > 0) continue;   // (the wheels behind)
          const sf = this.mem[at(0xC2) + k], off = sf >= 2 && sf <= 4, sm = !off && sf === 1 && slide; if (!off && !sm) continue;
          let n = (off ? Math.min(1, mph / 70) * 120 : 170) * dt; n = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
          for (let i = 0; i < n && X.parts.length < X.N - 200; i++) {
            const back = -go * mph * (off ? rnd(0.5, 1.6) : rnd(0.1, 0.6)), side = rnd(-1, 1), p = new T.Vector3(w[k][0] + rnd(-6, 6), w[k][1] + rnd(1, 5), w[k][2] + rnd(-6, 6));
            X.parts.push(off ? { p, v: new T.Vector3(fx / dir * back - fz / dir * side * 28, rnd(25, 60 + mph * 0.8), fz / dir * back + fx / dir * side * 28), g: 230, life: rnd(0.3, 0.75), age: 0, size: rnd(1.5, 4.8), rot: rnd(0, 6.3), spin: rnd(-9, 9), c: sf === 2 ? DIRT[(Math.random() * 3) | 0] : sf === 3 || LIT && LIT.on && LIT.U.weSnow.value ? ICE[(Math.random() * 3) | 0] : Math.random() < 0.6 ? soil : turf, keep: true, dust: true }
              : { p, v: new T.Vector3(fx / dir * back + rnd(-14, 14), rnd(10, 26), fz / dir * back + rnd(-14, 14)), g: -6, life: rnd(0.45, 1), age: 0, size: rnd(2.5, 6), puff: true, rot: rnd(0, 6.3), spin: rnd(-2, 2), c: SM[(Math.random() * 3) | 0], keep: true, dust: true });
          }
        }
      }
    }

    // Tyre marks: off the road (a wheel's surface in the car's state, car_surfaceWhl: 2..4 dirt, grass) each
    // wheel leaves a dark streak on the ground, kept for the race (up to MARKS segments, the oldest go first).
    // Each point is dropped onto the ground under the wheel (a short ray down onto the land pieces and the
    // plain), so the streak lies on slopes and crests rather than along the car's own tilt; no ground within
    // reach: the wheel is off it, and leaves nothing
    tyreMarks(race, cars, ease) {
      const MARKS = 6000;
      const X = this.marks || (this.marks = (() => {
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.BufferAttribute(new Float32Array(MARKS * 18), 3).setUsage(T.DynamicDrawUsage));
        // (the slope part clamped as the surfaces' own is (1e-4, see modernMaterial): unclamped, a mark on the plain, which is
        // 60 ranks back, was pushed back further than the plain itself and hidden near the camera: the marks began well behind the car)
        // (each mark one rank over the surface it lies on, through the same depth bias as that surface: the ground is drawn
        // well behind everything on it, so a mark at its true depth showed through what should hide it)
        g.setAttribute('rank', new T.BufferAttribute(new Float32Array(MARKS * 6), 1).setUsage(T.DynamicDrawUsage));
        if (ZSLICE) g.setAttribute('normal', new T.BufferAttribute(new Float32Array(MARKS * 18).fill(1), 3).setUsage(T.DynamicDrawUsage));   // (each mark's plane: its depth bias, see ZBIAS)
        // (and each pixel darkened once, however many marks overlap there (the stencil marks it): where the front and rear wheels
        // ran in one groove, or short segments met, the marks were darker, first off the road most of all)
        const mm = new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false, side: T.DoubleSide,
          stencilWrite: true, stencilRef: 2, stencilFunc: T.NotEqualStencilFunc, stencilZPass: T.ReplaceStencilOp, stencilFail: T.KeepStencilOp, stencilZFail: T.KeepStencilOp });   // (2: the car footprint uses 1)
        // (the in-car view: none under your own car, between the wheels: the car isn't drawn there, so the fresh marks under
        // it lay right in front of the camera; footOn, the car's turn (footR) and place (footT), its half size (footH))
        const FOOT = this.markFoot = { footOn: { value: 0 }, footR: { value: new T.Matrix3() }, footT: { value: new T.Vector3() }, footH: { value: new T.Vector2() } };
        mm.onBeforeCompile = sh => {
          Object.assign(sh.uniforms, FOOT); sh.uniforms.zVp = ZVP;
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float rank; varying float vRank; varying vec3 vMW;' + (ZSLICE ? ' uniform vec2 zVp;' : ''))
            .replace('#include <fog_vertex>', '#include <fog_vertex>' + ZBIAS('rank', 'false', '1e-4', 'normalMatrix * normal')).replace('#include <logdepthbuf_vertex>', '#include <logdepthbuf_vertex>\nvRank = rank; vMW = position;');
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRank; varying vec3 vMW; uniform float footOn; uniform mat3 footR; uniform vec3 footT; uniform vec2 footH;')
            .replace('void main() {', 'void main() {\n  if (footOn > 0.5) { vec3 l = footR * (vMW - footT); if (abs(l.x) < footH.x && abs(l.z) < footH.y) discard; }')
            .replace('#include <logdepthbuf_fragment>', `#include <logdepthbuf_fragment>
#if defined( USE_LOGDEPTHBUF ) && defined( USE_LOGDEPTHBUF_EXT )
{ float d0 = gl_FragDepthEXT, rk = floor((vRank + 0.5) / ${RANKS}.0), ti = vRank - rk * ${RANKS}.0; gl_FragDepthEXT = d0 - rk * (0.6 * min(fwidth(d0), 1e-4) + 1e-5) - ti * ${TIE_D}; }
#endif`);
        };
        mm.customProgramCacheKey = () => 'marks';
        const mesh = new T.Mesh(g, mm);
        mesh.frustumCulled = false; mesh.renderOrder = 2; this.scene.add(mesh);
        return { g, mesh, n: 0, head: 0, last: new Map() };
      })());
      if (!race) { if (this.lastFrame && !this.raceView) { X.n = 0; X.head = 0; X.last.clear(); X.g.setDrawRange(0, 0); } X.mesh.visible = false; return; }
      const gf = this.rw(this.S.state + GAME_FRAME);
      if (gf + 20 < (X.gf || 0)) { X.n = 0; X.head = 0; X.last.clear(); X.g.setDrawRange(0, 0); }   // (a restart)
      X.gf = gf;
      X.mesh.visible = X.n > 0;
      const D = this.D << 4, P = X.g.attributes.position.array;
      // (the ground: the fixed track pieces, the plain, and the land drawn frame by frame, slopes included;
      // the frame-by-frame buffers change every frame, so they are given a bounding sphere that holds anything)
      for (const d of [this.dyn, this.dynFlat]) if (!d.geo.userData.bigSphere) { d.geo.boundingSphere = new T.Sphere(new T.Vector3(), 1e9); d.geo.userData.bigSphere = true; }
      const ray = this.markRay || (this.markRay = new T.Raycaster()), targets = this.statics.children.concat(this.ground, this.dynFlat.mesh, this.dyn.mesh);
      const DOWN = new T.Vector3(0, -1, 0), nM = new T.Matrix3();
      const onGround = (w, side) => {
        ray.set(w.clone().setY(w.y + 25), DOWN); ray.near = 0; ray.far = 45;
        const hits = ray.intersectObjects(targets, false), hit = hits[0];
        if (!hit) return null;
        const n = hit.face ? hit.face.normal.clone().applyMatrix3(nM.getNormalMatrix(hit.object.matrixWorld)) : new T.Vector3(0, 1, 0);
        if (hit.instanceId != null) { const im = new T.Matrix4(); hit.object.getMatrixAt(hit.instanceId, im); n.copy(hit.face.normal).applyMatrix3(nM.getNormalMatrix(im)); }
        n.normalize(); if (n.y < 0) n.negate();
        if (n.y < 0.35) return null;   // (a wall, not ground)
        // (on the plain, drawn 60 ranks back, a whole rank over it: a tie's step there is lost in the depth buffer and the mark hid)
        // (elsewhere three over the topmost there, or over any road (LAYER): a hilltop's own face is as high as the road on it, and a mark lies
        // on what is painted on a road too, beside the wheel or under it (hires-edge.js))
        let r0 = -1e9; for (const h of hits) if (h.distance < hit.distance + 2) { const ra = h.object.geometry.getAttribute('rank'); r0 = Math.max(r0, ra && h.face ? ra.getX(h.face.a) : 0); }
        const rank = r0 < 0 ? r0 + RANKS : Math.max(r0, LAYER * RANKS) + 3 * RANKS;
        return { p: hit.point.clone().addScaledVector(n, 0.2), s: side.clone().addScaledVector(n, -side.dot(n)), rank };
      };
      const first = X.head; let added = false;
      const kerb = [-1, -1, -1, -1], kerbFront = [1, 1, 0, 0], kerbSurf = [-1, -1, -1, -1];
      const rim = !!(root.stuntsWheel && root.stuntsWheel.active), look = rim || !!(root.StuntsFeel && root.StuntsFeel.kerb) && gf !== this.kerbGf;   // (what is under the wheels: for a wheel in each picture; for a gamepad's rumble once a tick, and only under those on the grass)
      this.markFoot.footOn.value = 0;
      // (each car's wheels from its full shape, wherever it is: far off the game draws a car's low-detail shape, which has
      // none, and the car isn't drawn at all from the in-car camera; then its place comes from the game's state)
      const gcf = this.S.gameconfig;
      for (const ci of [2, 3]) {
        if (ci === 3 && !this.mem[D + gcf + 6]) continue;   // (no opponent)
        const st = this.S.state + 0x152 + (ci - 2) * this.O.car;
        const o = cars.find(c => this.carIdx && this.carIdx.get(c.ptr) === ci);
        const c = this.cur.st && this.cur.st[ci - 2], q = this.prev && this.prev.st && this.prev.st[ci - 2];
        const M = o ? ease(o) : c && q ? c.map((v, k) => q[k] + (v - q[k]) * this.easeA) : c;   // (not drawn: eased between frames as a drawn car is)
        if (!M) continue;
        const sh = this.shape(this.rw(this.S.trkObjectList + ci * 14 + 4), o ? o.paint : this.mem[D + gcf + (ci === 2 ? 4 : 11)]);
        if (ci === 2 && sh.bb && this.mem[D + this.S.cameramode] === 0) {   // (your car, from the in-car camera: its footprint, a little over)
          const F = this.markFoot, bb = sh.bb; F.footOn.value = 1;
          F.footR.value.set(M[0], M[4], M[8], M[1], M[5], M[9], M[2], M[6], M[10]);   // (world to the car's own axes: the turn's transpose)
          F.footT.value.set(M[3], M[7], M[11]);
          F.footH.value.set(Math.max(-bb[0], bb[3]) + 4, Math.max(-bb[2], bb[5]) + 4);
        }
        // (which of the game's four wheels each drawn one is: its own number in the shape, the order car_surfaceWhl at +0xC2 has
        // too. It was the nearest of the game's own wheel places, but those are of its newest frame, at speed more than the
        // car's length further on: a front wheel took the back one's, and the two drew one mark between them)
        for (const p of sh.prims) {
          if (!p.wheelCtr || p.wheelAt == null) continue;   // (nor a spare)
          const c = p.wheelCtr;
          const x = c[0], y = c[1] - p.wheelR + (o && o.wy ? o.wy[p.wheelAt] : 0), z = -c[2];
          const w = new T.Vector3(M[0] * x + M[1] * y + M[2] * z + M[3], M[4] * x + M[5] * y + M[6] * z + M[7], M[8] * x + M[9] * y + M[10] * z + M[11]);
          const idx = p.wheelAt;
          const surf = this.mem[D + ((st + this.O.cs(0xC2) + idx) & 0xFFFF)], key = ci + ':' + idx, fw = this.easeA < 0.5 && this.prev && this.prev.ws ? this.prev.ws : this.cur.ws, on = fw && fw[ci - 2] ? fw[ci - 2].surf[idx] : surf;   // (on: what it stands on in the picture; read from the game now, a mark began a frame or two before the grass)
          const side = new T.Vector3(M[0], M[4], M[8]).normalize().multiplyScalar(Math.min(p.wheelHalf || 4, 8));
          if (ci === 2 && look && (rim || surf === 4)) { kerb[idx] = this.matUnder(w); kerbFront[idx] = p.front ? 1 : 0; kerbSurf[idx] = surf; }   // (a wheel: all four, whatever the game says they are on: a corner's kerb lies past the road's edge, and the physics there sees grass)
          const prev = X.last.get(key);
          if (on < 2 || on > 4) { X.last.delete(key); continue; }
          if (prev && prev.p.distanceTo(w) < 6) continue;
          // (a long step between two frames, a fast car on a slow frame: laid in pieces, each dropped onto the ground, so the
          // streak still reaches the wheel and follows the ground's curve; only a jump, the car put elsewhere, starts afresh.
          // It used to start afresh past 60, a car's length: at speed on a slow computer the marks stopped behind the car)
          const d = prev ? prev.p.distanceTo(w) : 1e9, n = d > 900 ? 0 : Math.ceil(d / 40);
          let pv = prev, ok = true;
          for (let k = 1; k <= Math.max(n, 1) && ok; k++) {
            const wk = n > 1 && k < n ? prev.p.clone().lerp(w, k / n) : w, g = onGround(wk, side);
            if (!g) { ok = false; break; }
            if (n) {
              const a0 = pv.g.p.clone().sub(pv.g.s), a1 = pv.g.p.clone().add(pv.g.s), b0 = g.p.clone().sub(g.s), b1 = g.p.clone().add(g.s);
              const o9 = X.head * 18;
              [a0, a1, b1, a0, b1, b0].forEach((v, k) => { P[o9 + k * 3] = v.x; P[o9 + k * 3 + 1] = v.y; P[o9 + k * 3 + 2] = v.z; });
              const RK = X.g.attributes.rank.array, rk = Math.max(pv.g.rank, g.rank); for (let k = 0; k < 6; k++) RK[X.head * 6 + k] = rk;
              if (ZSLICE) { const nn = b1.clone().sub(a0).cross(a1.clone().sub(b0)).normalize(), N = X.g.attributes.normal.array; for (let k = 0; k < 6; k++) nn.toArray(N, o9 + k * 3); }
              X.head = (X.head + 1) % MARKS; X.n = Math.min(MARKS, X.n + 1); added = true;
            }
            pv = { p: wk, g };
          }
          if (ok) X.last.set(key, pv); else X.last.delete(key);
        }
      }
      // (only the new ones sent, with what was not sent yet, and all of it as the ring begins again: not the 6000 there is room for)
      const send = a => { const n = 6 * a.itemSize, R = a.updateRange, all = X.head <= first, was = R.count >= 0, from = all ? 0 : first * n, to = all ? a.array.length : X.head * n, end = was ? Math.max(to, R.offset + R.count) : to; R.offset = was ? Math.min(from, R.offset) : from; R.count = end - R.offset; a.needsUpdate = true; };
      if (added) { send(X.g.attributes.position); send(X.g.attributes.rank); if (ZSLICE) send(X.g.attributes.normal); X.g.setDrawRange(0, X.n * 6); X.mesh.visible = true; }
      if (look) { this.kerbGf = gf; this.wheelMat = kerb; this.wheelFront = kerbFront; this.wheelSurf = kerbSurf; this.wheelMatAt = performance.now(); }
    }

    // The game material under a wheel of your car (for the kerb's rumble in a wheel, lgffb.js, and a gamepad, carfeel.js): the physics doesn't see a kerb
    // (past the road's edge it sees grass), the kerb being paint (its own faces, laid over the ground's), so it is found here, a ray down onto the track
    // pieces as for the tyre marks, the topmost face (the paint over the road) at the nearest hit. -2: nothing in reach,
    // -3: something, but none of it with a material (the plain, or a face of the original's picture not known)
    matUnder(w) {
      const ray = this.kerbRay || (this.kerbRay = new T.Raycaster());
      ray.set(w.clone().setY(w.y + 25), new T.Vector3(0, -1, 0)); ray.near = 0; ray.far = 45;
      // (the pieces near the camera, those the original drew this frame, are drawn from its picture (dyn, dynFlat), their
      // copies in statics shrunk to nothing: the ray goes through both)
      const hits = ray.intersectObjects(this.statics.children.concat(this.dyn.mesh, this.dynFlat.mesh), false);
      let best = null, br = -1;
      for (const h of hits) {
        if (h.distance > hits[0].distance + 2) break;
        const g = h.object.geometry, ra = g.getAttribute('rank'), r = ra && h.face ? ra.getX(h.face.a) : 0;
        if (r > br && g.getAttribute('smat') && h.face) { br = r; best = h; }
      }
      return best ? best.object.geometry.getAttribute('smat').getX(best.face.a) : hits.length ? -3 : -2;
    }

    // Contact shadows: under each car a soft oval, darkest right under it and fading out to its edges (the sun
    // shadow above it keeps the car's outline). Laid on the ground under the car (a ray down, as the tyre marks),
    // turned with the car and the ground's slope; lighter and wider the higher the car is off the ground.
    // Under a tunnel's roof there is no sun, so no sun shadow: each car there gets its own shape, flattened onto the
    // plane under its wheels (along the sun's direction, so it falls as the shadow outside does), as a darker patch.
    tunnelShadows(race, cars, ease) {
      if (!this.footBuf) {
        // (drawn after the ground and before the cars, darkening what is already there; pulled towards the camera so the
        // pipe's curved floor, higher at the sides than the plane under the wheels, does not hide it; a stencil keeps
        // overlapping faces from darkening twice; drawn only where it lands under a roof, so as the car leaves a tunnel,
        // or crosses a gap between two, the sun's shadow outside takes over along the tunnel's mouth, not all at once)
        const m = new T.MeshBasicMaterial({ color: 0x8c8c8c, blending: T.CustomBlending, blendSrc: T.ZeroFactor, blendDst: T.SrcColorFactor, blendEquation: T.AddEquation,
          depthWrite: false, side: T.DoubleSide, fog: false, stencilWrite: true, stencilRef: 1, stencilFunc: T.NotEqualStencilFunc, stencilZPass: T.ReplaceStencilOp });
        m.onBeforeCompile = sh => {
          sh.uniforms.roofA = ROOF.a; sh.uniforms.roofLo = ROOF.lo;
          sh.vertexShader = 'varying vec3 vRw;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vRw = position;\n  mvPosition.xyz *= max(0.2, 1.0 - 30.0 / length(mvPosition.xyz)); gl_Position = projectionMatrix * mvPosition;');
          sh.fragmentShader = `varying vec3 vRw; uniform vec4 roofA[${NROOF}]; uniform float roofLo[${NROOF}];\n` + sh.fragmentShader.replace('void main() {', `void main() {
  bool under = false;
  for ( int i = 0; i < ${NROOF}; i ++ ) { vec4 a = roofA[ i ]; if ( vRw.x > a.x && vRw.x < a.z && vRw.z > a.y && vRw.z < a.w && vRw.y < roofLo[ i ] ) under = true; }
  if ( ! under ) discard;`);
        };
        this.footBuf = new DynBuf(m);
        this.footBuf.solid = true; this.footBuf.mesh.renderOrder = 0.5; this.footBuf.mesh.castShadow = false; this.dynCar.mesh.renderOrder = 1; this.scene.add(this.footBuf.mesh);
      }
      const fb = this.footBuf; fb.mesh.visible = false;
      if (!race) return;
      // (the cars near a roof: their shadows may reach under it)
      const near = (x, y, z, e) => { for (let i = 0; i < NROOF; i++) { const a = ROOF.a.value[i]; if (x > a.x - e && x < a.z + e && z > a.y - e && z < a.w + e && y < ROOF.lo.value[i]) return true; } return false; };
      const list = cars.filter(o => { const M = ease(o); return near(M[3], M[7], M[11], 600); });
      if (!list.length) return;
      // (cast along the sun's direction, as the shadow outside falls, onto the plane under the car's wheels)
      const d = SUN_DIR.value, flat = o => {
        const M = ease(o), bb = this.shape(o.ptr, o.paint).bb, y0 = o.rest ? o.rest.lo : bb ? bb[1] : 0;
        const l = Math.hypot(M[1], M[5], M[9]) || 1, n = [M[1] / l, M[5] / l, M[9] / l];
        const q = [M[3] + M[1] * y0, M[7] + M[5] * y0, M[11] + M[9] * y0], dv = [d.x, d.y, d.z];
        const nd = Math.max(0.35, n[0] * dv[0] + n[1] * dv[1] + n[2] * dv[2]), nq = n[0] * q[0] + n[1] * q[1] + n[2] * q[2];
        const R = M.slice();
        for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
          const nm = n[0] * M[c] + n[1] * M[4 + c] + n[2] * M[8 + c];
          R[r * 4 + c] = M[r * 4 + c] - dv[r] * (nm - (c === 3 ? nq : 0)) / nd;
        }
        return R;
      };
      fb.fill(this, list, flat, false); fb.mesh.visible = true;
    }

    contactShadows(race, cars, ease) {
      if (!this.blobs) {
        const c = document.createElement('canvas'); c.width = c.height = 128;
        const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.95, 'rgba(0,0,0,0.4)'); gr.addColorStop(0.99, 'rgba(0,0,0,0)');   // (dark under the car, lighter outwards, then a hard edge: low-poly crisp, not a blur)
        g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
        const tex = new T.CanvasTexture(c);
        this.blobs = [0, 1].map(() => {
          const m = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, fog: false }));
          m.renderOrder = 2; m.frustumCulled = false; m.visible = false; this.scene.add(m); return m;
        });
        this.blobRay = new T.Raycaster();
      }
      this.blobs.forEach(b => { b.visible = false; });
      this.stageShadow = null;
      // car select: a soft blob on the turntable, turning with the car. The turntable is the original's picture
      // (the 3D view shows only through the car's own pixels), so the page darkens the picture there: the
      // blob's centre and half-axes in the 320x200 frame (the sun's hard shadow only ever showed as a sliver
      // along the car's outline, flickering as it turned)
      if (!race && this.stageUp && cars.length && !this.previewView) {   // (not the track menu's overview: its blob covered the screen)
        const o = cars[0], M = ease(o), sh = this.shape(o.ptr, o.paint), bb = sh.bb, b = this.blobs[0]; if (!bb) return;
        const X = new T.Vector3(M[0], M[4], M[8]), Y = new T.Vector3(M[1], M[5], M[9]), Z = new T.Vector3(M[2], M[6], M[10]);
        const c = new T.Vector3(M[3], M[7], M[11]).addScaledVector(X, (bb[0] + bb[3]) / 2).addScaledVector(Y, this.footOf(sh)).addScaledVector(Z, -(bb[2] + bb[5]) / 2);
        b.matrixAutoUpdate = false;
        b.matrix.makeBasis(X.multiplyScalar((bb[3] - bb[0]) * 1.7), Y.normalize(), Z.multiplyScalar((bb[5] - bb[2]) * 1.3)).setPosition(c);
        const px = v => { v.project(this.cam); return [(v.x * (this.wide || 1) + 1) * 160, (1 - v.y) * 100]; };
        const hx = X.clone().multiplyScalar(0.5), hz = Z.clone().multiplyScalar(0.5);
        const p0 = px(c.clone()), pa = px(c.clone().add(hx)), pb = px(c.clone().add(hz));
        // (the turntable opened a little past the car's footprint: its sun shadow, on the stage disc, shows there)
        this.stageShadow = { c: p0, a: [(pa[0] - p0[0]) * 1.5, (pa[1] - p0[1]) * 1.5], b: [(pb[0] - p0[0]) * 1.3, (pb[1] - p0[1]) * 1.3] };
        return;
      }
      CAR_P.value[0].set(0, 0, 0, 0); CAR_P.value[1].set(0, 0, 0, 0);
      if (!race) return;
      // the sun's shadows darker round the cars (see CAR_P); no extra shape of their own
      let q = 0;
      for (const o of cars) {
        if (q >= 2) break;
        const ci = this.carIdx && this.carIdx.get(o.ptr); if (ci == null) continue;
        const M = ease(o); if (LIT && LIT.on) { const bb = this.shape(o.ptr, o.paint).bb, H = LIT.U.liCarH.value[q]; LIT.U.liCar.value[q].set(M[0], M[1], M[2], M[3], M[4], M[5], M[6], M[7], M[8], M[9], M[10], M[11], 0, 0, 0, 1).invert().premultiply(new T.Matrix4().makeTranslation(-(bb[0] + bb[3]) / 2, -bb[1], (bb[2] + bb[5]) / 2)); H.set((bb[3] - bb[0]) / 2 - 3, (bb[5] - bb[2]) / 2 - 3, (bb[4] - bb[1]) * 0.8, 1); }
        CAR_P.value[q++].set(M[3], M[7], M[11], 1);
      }
      if (LIT) for (let i = q; i < 2; i++) LIT.U.liCarH.value[i].w = 0;
      if (q >= 0) return;
      const targets = this.statics.children.concat(this.ground, this.dynFlat.mesh, this.dyn.mesh), nM = new T.Matrix3(), im = new T.Matrix4();
      let k = 0;
      for (const o of cars) {
        if (k >= 2) break;
        const ci = this.carIdx && this.carIdx.get(o.ptr); if (ci == null) continue;
        const M = ease(o), sh = this.shape(o.ptr, o.paint), bb = sh.bb; if (!bb) continue;
        const pos = new T.Vector3(M[3], M[7], M[11]);
        this.blobRay.set(pos.clone().setY(pos.y + 20), new T.Vector3(0, -1, 0)); this.blobRay.near = 0; this.blobRay.far = 400;
        const hit = this.blobRay.intersectObjects(targets, false)[0];
        if (!hit || !hit.face) continue;
        const n = hit.face.normal.clone();
        if (hit.instanceId != null) { hit.object.getMatrixAt(hit.instanceId, im); n.applyMatrix3(nM.getNormalMatrix(im)); } else n.applyMatrix3(nM.getNormalMatrix(hit.object.matrixWorld));
        n.normalize(); if (n.y < 0) n.negate(); if (n.y < 0.35) continue;
        const h = Math.max(0, pos.y + bb[1] - hit.point.y), lift = Math.min(1, h / 250);
        const b = this.blobs[k++];
        // the car's heading laid into the ground's plane
        const fwd = new T.Vector3(M[2], M[6], M[10]); fwd.addScaledVector(n, -fwd.dot(n)).normalize();
        const side = new T.Vector3().crossVectors(n, fwd).normalize();
        b.matrixAutoUpdate = false;
        const grow = 1 + lift * 0.8, w = (bb[3] - bb[0]) * 1.25 * grow, l = (bb[5] - bb[2]) * 1.15 * grow;
        b.matrix.makeBasis(side.multiplyScalar(w), n, fwd.multiplyScalar(l)).setPosition(hit.point.clone().addScaledVector(n, 0.5));
        b.material.opacity = 0.55 * (1 - lift * 0.85);
        b.visible = b.material.opacity > 0.02;
      }
    }

    // Each car's own shadow map: centred on the car, its texels kept fixed along the sun's axes as it moves (no crawling
    // edges); its depths over the same range as the sun's, so its shadow fades from what casts it alike (getShadow).
    // A car's light adds no light: only its shadow counts (getShadow keeps each map's apart; where shadows overlap, darker).
    carSunsAt(race, cars, ease, sunDir) {
      const ax = new T.Vector3().crossVectors(this.sun.up, sunDir).normalize(), ay = new T.Vector3().crossVectors(sunDir, ax), c = new T.Vector3(); let tx = 2 * CAR_SH_R / CAR_SH_N;
      let q = 0;
      if (race) for (const o of cars) {
        if (q >= 2) break;
        const M = ease(o); c.set(M[3], M[7], M[11]);
        const l = this.carSuns[q++], sc = l.shadow.camera;
        // (by the hour: a map just the car's size, its edges some three times as fine: a shadow leaves the car as wide as the sun sees it)
        const hr = this.farAt && LIT; let R = CAR_SH_R; if (hr) { const bb = this.shape(o.ptr, o.paint).bb; R = Math.min(R, Math.ceil(Math.hypot(...[0, 1, 2].map(i => Math.max(Math.abs(bb[i]), Math.abs(bb[i + 3])))) / 0.78 / 16) * 16); tx = 2 * R / CAR_SH_N; }
        if (sc.right !== R) { sc.left = sc.bottom = -R; sc.right = sc.top = R; sc.updateProjectionMatrix(); }
        const fx = Math.round(c.dot(ax) / tx) * tx, fy = Math.round(c.dot(ay) / tx) * tx, fz = c.dot(sunDir);
        l.target.position.copy(ax).multiplyScalar(fx).addScaledVector(ay, fy).addScaledVector(sunDir, fz); l.position.copy(l.target.position).addScaledVector(sunDir, 2 * CAR_SH_R);
        if (sc.far - sc.near !== SH_RANGE.value) { sc.near = CAR_SH_R; sc.far = sc.near + SH_RANGE.value; sc.updateProjectionMatrix(); }
        l.shadow.bias = hr ? -0.7 / SH_RANGE.value : this.sun.shadow.bias; l.shadow.normalBias = hr ? 0.1 : NB;
        l.target.updateMatrixWorld(); l.updateMatrixWorld(); l.shadow.needsUpdate = true; l.userData.parked = false;
      }
      // (a map not in use: out of the way, far below everything, drawn once more there, empty: the shaders keep a map's last
      // matrix and picture till it's drawn again)
      for (; q < 2; q++) { const l = this.carSuns[q]; if (l.userData.parked) continue; l.target.position.set(0, -1e6, 0); l.position.set(0, -1e6 + 2 * CAR_SH_R, 0); l.target.updateMatrixWorld(); l.updateMatrixWorld(); l.shadow.needsUpdate = l.userData.parked = true; }
      // (drawn now, the cars alone: the renderer draws a shadow map with everything its camera sees, so these are drawn
      // by a camera that sees only layer 5, the cars' casting shape and these lights, and kept out of the main pass's
      // shadows, autoUpdate off; the casting shape draws nothing to the screen)
      // (their shader made first, by ready(): a shadow map is drawn before its picture's lights are counted, and of a picture never drawn before
      // that is none, so the first map had a shader made for no lights at all, used the once)
      if (this.carSuns.some(l => l.shadow.needsUpdate)) { this.scene.updateMatrixWorld(); this.ready('cars', this.carShScene, this.carShCam, [[this.dynCarSh.mesh]]); this.r.render(this.carShScene, this.carShCam); }
    }

    // The tunnels' roofs nearest these places, for the shade under them
    roofsAt(cps, off = 0) {
      // (the roofs as strips: pieces in a row joined, so a long tunnel takes one slot and the nearest strips cover
      // every tunnel in view; ranked by the camera's or a car's distance to the strip, whichever is nearer: a TV
      // camera far off still sees the car's tunnel shaded)
      if (!this.roofStrips || this.roofStrips.n !== this.roofs.length) this.roofStrips = roofStrips(this.roofs);
      const d2 = (q, c) => Math.max(0, q[0] - c.x, c.x - q[2]) ** 2 + Math.max(0, q[1] - c.z, c.z - q[3]) ** 2;
      const lamps = LIT && LIT.on && (LIT.name === 'night' || LIT.name === 'dusk'), near = this.roofStrips.filter(q => !q[5] || lamps).map(q => [Math.min(...cps.map(c => d2(q, c))), q]).sort((a, b) => a[0] - b[0]);
      for (let i = 0; i < NROOF; i++) {
        const q = near[i] && near[i][1], pad = 10;
        if (!q) { ROOF.a.value[i].set(1, 1, 0, 0); continue; }
        // (a round tunnel's no wider than it is: the blocks beside its mouth reach a little way in, and had a strip of the inside's light)
        const al = q[2] - q[0] > q[3] - q[1], ac = q[5] ? pad : 0.5, lx = al ? pad : ac, lz = al ? ac : pad;
        ROOF.a.value[i].set(q[0] - lx, q[1] - lz, q[2] + lx, q[3] + lz); ROOF.lo.value[i] = q[5] ? -q[4] : q[4] - off;   // (below nought: for the lamps' light only, no shade)
      }
      ROOF.u.value.set(1e9, 1e9, -1e9, -1e9); for (const v of ROOF.a.value) if (v.z > v.x) { const b = ROOF.u.value; b.set(Math.min(b.x, v.x), Math.min(b.y, v.y), Math.max(b.z, v.z), Math.max(b.w, v.w)); }
    }

    // The light by the hour (hires-light.js): one map of the whole track's shadows, the track box as the sun sees it filling it (a
    // low sun sees it flat: fine along the ground too), drawn once a track and an hour. Nothing in it moves with the camera, so no
    // shadow's edge does. What moves (a piece the game itself draws) casts into the near map only; the cars into their own
    farSun(hr) {
      const L = this.sun, sh = L.shadow, sc = sh.camera, key = this.worldVer + ':' + hr.ver, want = Math.min(this.r.capabilities.maxTextureSize, this.farMax || (this.phone ? 4096 : 8192));
      if (!this.r.shadowMap.enabled) { if (this.farAt) this.farFree(); return; }   // (shadows off: nothing to work out, and the map's memory given back)
      if (!this.farDirty && this.farAt === key && sh.map) { this.farBias(sh, sc); return; }
      const mb = this.mapBox, d = hr.dir, ax = new T.Vector3().crossVectors(L.up, d).normalize(), ay = new T.Vector3().crossVectors(d, ax), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], v = new T.Vector3();
      if (!mb || mb.x0 > mb.x1) return;
      let top = 200; { const M = new T.Matrix4(); for (const im of this.statics.children) { const g = im.geometry; if (!g.boundingBox) g.computeBoundingBox(); for (let j = 0; j < im.count; j++) { im.getMatrixAt(j, M); if (M.elements[5]) top = Math.max(top, M.elements[13] + g.boundingBox.max.y * M.elements[5]); } } }
      for (let i = 0; i < 8; i++) { v.set(i & 1 ? mb.x0 - 40 : mb.x1 + 40, i & 2 ? -10 : top + 10, i & 4 ? mb.z0 - 40 : mb.z1 + 40); [ax, ay, d].forEach((a, k) => { const q = v.dot(a); lo[k] = Math.min(lo[k], q); hi[k] = Math.max(hi[k], q); }); }
      // (as deep again behind as the longest shadow reaches past the track's edge)
      const ex = (hi[0] - lo[0]) / 2, ey = (hi[1] - lo[1]) / 2, back = Math.min(40000, top / Math.max(0.03, d.y)), dep = hi[2] - lo[2] + back + 200;
      if (sh.mapSize.x !== want) { if (this.shFree) this.shFree(L); sh.mapSize.setScalar(want); }
      L.target.position.copy(ax).multiplyScalar((lo[0] + hi[0]) / 2).addScaledVector(ay, (lo[1] + hi[1]) / 2).addScaledVector(d, hi[2]); L.position.copy(L.target.position).addScaledVector(d, 200);
      sc.left = -ex; sc.right = ex; sc.bottom = -ey; sc.top = ey; sc.near = 100; sc.far = 100 + dep; sc.updateProjectionMatrix();
      this.farAt = key; this.farDirty = false; this.farN = (this.farN || 0) + 1; sh.needsUpdate = true; this.farBias(sh, sc);
      hr.U.liF0.value.set(6 * ex, 6 * ey, 1.2 / want, 1.2 / want); hr.U.liShT.value.set(2 * ex / want, 2 * NEAR_SH_R / NEAR_SH_N, 12, 26);   // (liThin stays: its copy belongs to the map there is, kept or drawn anew, and is made with it)
    }
    farBias(sh, sc) { sh.bias = -2.5 / (sc.far - sc.near); sh.normalBias = 0; }
    // (back to the map the menus' pictures use, with the offsets a race leaves it)
    farFree() { const sh = this.sun.shadow; this.farAt = null; root.StuntsLight.thinFree(); if (this.shFree) this.shFree(this.sun); sh.mapSize.setScalar(2048); sh.camera.right = NaN; sh.bias = -0.00012 * 4000 / 7000; sh.normalBias = Math.max(NB, 0.7 * 2 * 7000 / 2048); }

    // The near map: round the camera, a little ahead, its texels fixed along the sun's axes as it moves; its depths over
    // the same range as the sun's (the same offsets and fades); drawn with everything that casts, in the main render
    takeSlot() { if (this.slot === false) return false; this.slot = false; return true; }

    nearSunAt(race, fwd, sunDir) {
      const l = this.nearSun, sc = l.shadow.camera;
      if (!race || !this.camPos) {
        if (!l.userData.parked) { l.target.position.set(0, -1e6, 0); l.position.set(0, -1e6 + 1000, 0); l.target.updateMatrixWorld(); l.updateMatrixWorld(); l.shadow.needsUpdate = l.userData.parked = true; this.nearKey = null; }
        return;
      }
      const ax = new T.Vector3().crossVectors(this.sun.up, sunDir).normalize(), ay = new T.Vector3().crossVectors(sunDir, ax), tx = 2 * NEAR_SH_R / NEAR_SH_N * 16;   // (in steps of 16 texels: drawn again only when it moves, see below)
      const c = this.camPos.clone().addScaledVector(fwd.clone().setY(0).normalize(), NEAR_AHEAD), ss = this.sun.shadow.camera, back = this.sun.position.distanceTo(this.sun.target.position);
      // (by the hour: pressed flat for a low sun, as fine up and down as that lets it be, about the land's heights near here; and held in
      // steps along the sun's way as well, so nothing in it shifts at all while the camera moves)
      // (the heights: from the ground to a little over the camera, in three sizes, so its steps seldom change)
      const hr = this.farAt && LIT; if (hr) { const w = (c.y + 220) / 2, L = [240, 360, 540], n = this.nearH || 0; this.nearH = w > L[n] ? L.findIndex((x, i) => x >= w || i === 2) : n && w < 0.8 * L[n - 1] ? n - 1 : n; }
      const nh = [240, 360, 540][this.nearH || 0], ry = hr ? Math.min(NEAR_SH_R, NEAR_SH_R * sunDir.y + nh * Math.sqrt(1 - sunDir.y * sunDir.y)) : NEAR_SH_R, ty = hr ? tx * ry / NEAR_SH_R : tx; if (hr) c.y = nh < 540 ? nh - 60 : Math.max(480, c.y - 300);
      const fx = Math.round(c.dot(ax) / tx) * tx, fy = Math.round(c.dot(ay) / ty) * ty, fz = hr ? Math.round(c.dot(sunDir) / 64) * 64 : c.dot(sunDir);
      l.target.position.copy(ax).multiplyScalar(fx).addScaledVector(ay, fy).addScaledVector(sunDir, fz); l.position.copy(l.target.position).addScaledVector(sunDir, hr ? 26000 : back);
      if (sc.top !== ry || sc.right !== NEAR_SH_R) { sc.right = NEAR_SH_R; sc.left = -NEAR_SH_R; sc.top = ry; sc.bottom = -ry; sc.updateProjectionMatrix(); } if (hr) { const s = hr.U.liShT.value; s.set(s.x, 2 * NEAR_SH_R / NEAR_SH_N, 12, 26); hr.U.liF3.value.set(6 * NEAR_SH_R, 6 * ry, 1.2 / NEAR_SH_N, 1.2 / NEAR_SH_N); }
      if (sc.near !== ss.near || sc.far !== ss.far) { sc.near = ss.near; sc.far = ss.far; sc.updateProjectionMatrix(); }
      l.shadow.bias = this.sun.shadow.bias; l.shadow.normalBias = hr ? 0 : NB;
      l.target.updateMatrixWorld(); l.updateMatrixWorld(); l.userData.parked = false;
      l.shadow.needsUpdate = true;   // (every picture: a steady cost, as the sun's map, issue 37)
    }

    // The same map on the track screen, round what is looked at: as wide as the camera is far off, so a step of it is finer than a dot of
    // the picture at any zoom. None of it from right back, where the whole track's map will do: it grows from the middle of the picture as
    // one zooms in, no shadow changing all at once. c: the place looked at; d: how far off
    mapNear(hr, c, d, dir) {
      const l = this.nearSun, sc = l.shadow.camera, t = Math.min(1, Math.max(0, (0.95 - this.pvZoom) / 0.25)), R = Math.ceil(0.7 * d * t * t * (3 - 2 * t) / 64) * 64, ss = this.sun.shadow.camera;
      if (R < 128) { this.nearSunAt(false); return; }
      const ax = new T.Vector3().crossVectors(this.sun.up, dir).normalize(), ay = new T.Vector3().crossVectors(dir, ax), ry = hr ? Math.min(R, R * dir.y + 300 * Math.sqrt(1 - dir.y * dir.y)) : R, tx = 2 * R / NEAR_SH_N * 16, ty = tx * ry / R, p = new T.Vector3(c.x, hr ? 240 : 0, c.z);   // (240, 300: the middle and half the height of all that stands on a track)
      l.target.position.copy(ax).multiplyScalar(Math.round(p.dot(ax) / tx) * tx).addScaledVector(ay, Math.round(p.dot(ay) / ty) * ty).addScaledVector(dir, hr ? Math.round(p.dot(dir) / 64) * 64 : 0);
      l.position.copy(l.target.position).addScaledVector(dir, hr ? 26000 : this.sun.position.distanceTo(this.sun.target.position));
      if (sc.right !== R || sc.top !== ry || sc.near !== ss.near || sc.far !== ss.far) { sc.right = R; sc.left = -R; sc.top = ry; sc.bottom = -ry; sc.near = ss.near; sc.far = ss.far; sc.updateProjectionMatrix(); }
      if (hr) { hr.U.liShT.value.y = 2 * R / NEAR_SH_N; hr.U.liF3.value.set(6 * R, 6 * ry, 1.2 / NEAR_SH_N, 1.2 / NEAR_SH_N); }
      l.shadow.bias = this.sun.shadow.bias; l.shadow.normalBias = hr ? 0 : Math.max(NB, 1.4 * R / NEAR_SH_N);
      l.target.updateMatrixWorld(); l.updateMatrixWorld(); l.userData.parked = false; l.shadow.needsUpdate = true;
    }

    // The shadow maps as depth pictures, compared by the graphics chip (WebGL2): a map drawn as depths alone, no colour
    // written, and looked up once where ogShadow4 read four texels, unpacked each and weighed them: the chip compares the
    // four round the point and weighs them the same way (a comparing sampler, filtered). The renderer knows no such maps,
    // so each light's is made here before it would make its own: the depth picture stands as the map's picture (what the
    // shaders are handed), comparing switched on behind the renderer's back. The near map and the sun's: no colour picture
    // at all; a car's (the height it flies at, getShadow; by the hour nothing reads it, and there is none) and the sun's in the baked
    // light's mode (its soft shadows) keep theirs, packed depths as before, for those plain reads (SH_RAW). Not on WebGL1, nor where the chip's answer to a
    // small test isn't the weighed one (shProbe), nor with ?shpack: the maps as before.
    shadowHw(want) {
      const r = this.r, gl = r.getContext(), sm = r.shadowMap, P = r.properties, draw = sm.render.bind(sm);
      SH_HW = (r.capabilities.isWebGL2 && this.shProbe()) && !!want;
      const raw = L => L === this.sun ? SH_RAW.sun : !this.carSuns ? null : L === this.carSuns[0] ? SH_RAW.c0 : L === this.carSuns[1] ? SH_RAW.c1 : null;
      const col = L => L === this.sun ? GI_U.giSoft.value > 0.5 : L !== this.nearSun && !this.farAt;
      const make = L => {
        const max = r.capabilities.maxTextureSize, w = Math.min(L.shadow.mapSize.x, max), h = Math.min(L.shadow.mapSize.y, max), prev = r.getRenderTarget(), face = r.getActiveCubeFace(), lev = r.getActiveMipmapLevel();
        const dt = new T.DepthTexture(w, h, this.farAt && L === this.sun ? T.UnsignedShortType : T.FloatType, undefined, undefined, undefined, T.LinearFilter, T.LinearFilter);   // (32-bit floats: compared as they are, no rounding of what is compared to them)
        const rt = new T.WebGLRenderTarget(w, h, { minFilter: T.NearestFilter, magFilter: T.NearestFilter, format: T.RGBAFormat });
        dt.name = rt.texture.name = L.name + '.shadowMap';
        if (col(L)) { rt.depthTexture = dt; r.setRenderTarget(rt); rt.shCol = rt.texture; const u = raw(L); if (u) u.value = rt.shCol; }
        else {   // (a frame buffer of its own, the depths alone: the renderer makes none without a colour picture)
          dt.needsUpdate = true; r.initTexture(dt); rt.shFb = P.get(rt).__webglFramebuffer = gl.createFramebuffer(); r.setRenderTarget(rt);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, P.get(dt).__webglTexture, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
        }
        r.state.bindTexture(gl.TEXTURE_2D, P.get(dt).__webglTexture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);   // (lit where the point is no further than the texel: step( z, depth ))
        r.state.unbindTexture(); r.setRenderTarget(prev, face, lev);
        rt.texture = dt; rt.shHw = true; return rt;
      };
      // (a light's map let go, of either kind: made again, as the kind then wanted, the next time it is drawn)
      this.shFree = L => {
        const rt = L.shadow.map, u = raw(L); if (u) u.value = null;
        if (!rt) return;
        if (rt.shFb) { gl.deleteFramebuffer(rt.shFb); P.remove(rt); rt.texture.dispose(); }
        else { if (rt.shCol) rt.texture = rt.shCol; rt.dispose(); }
        L.shadow.map = null; L.shadow.needsUpdate = true;
      };
      // (from one kind to the other while running: the maps made anew, the shaders too; for comparing the two)
      this.shSet = on => {
        on = !!on && !!this.shOk; if (on === SH_HW) return on;
        this.scene.traverse(o => { if (o.isLight && o.shadow) this.shFree(o); else if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
        return SH_HW = on;
      };
      sm.render = (lights, scene, cam) => {
        const far = this.farAt && sm.enabled && (sm.autoUpdate || sm.needsUpdate) && this.sun.shadow.needsUpdate && lights.includes(this.sun); if (far) for (let k = 0; k < 20 && gl.getError(); k++);   // (what others left: it would stand before the answer looked for below)
        if (SH_HW && sm.enabled && (sm.autoUpdate || sm.needsUpdate)) for (const L of lights) {
          const sh = L.shadow; if (!sh || !sh.autoUpdate && !sh.needsUpdate) continue;
          if (sh.map && (!sh.map.shHw || !sh.map.shCol !== !col(L))) this.shFree(L);
          if (sh.map === null) sh.map = make(L);
        }
        // (the whole track's map, once: the track as it stands, without what moves)
        if (far) {
          const m = this.dynShadow.mesh, M = new T.Matrix4(), was = []; m.castShadow = false;
          for (const h of this.hidden) { h.im.getMatrixAt(h.j, M); if (!M.elements[5]) { was.push(h); h.im.setMatrixAt(h.j, h.m); h.im.instanceMatrix.needsUpdate = true; } }
          FAR_ONLY.value = 1; draw([this.sun], scene, cam); FAR_ONLY.value = 0; m.castShadow = true;
          if (was.length) { M.makeScale(0, 0, 0); for (const h of was) { h.im.setMatrixAt(h.j, M); h.im.instanceMatrix.needsUpdate = true; } }
          let full = false; for (let e, k = 0; k < 20 && (e = gl.getError()); k++) if (e === gl.OUT_OF_MEMORY) full = true;
          if (full && this.sun.shadow.mapSize.x > 4096) { this.farMax = 4096; this.farDirty = true; }   // (no room for it: a quarter of the size, from the next picture on)
          else if (LIT) LIT.thin(this);
          lights = lights.filter(L => L !== this.sun); if (!lights.length) return;
        }
        return draw(lights, scene, cam);
      };
    }

    // (a test of the chip's comparing sampler: a 2 by 2 depth picture, its left texels near, its right ones far, looked up
    // across at a depth between: 0 and 1 at the texels' middles, a half and a quarter between them. A chip that answers
    // otherwise (the texel nearest only: the standard allows it) keeps the maps as before)
    shProbe() {
      const r = this.r, gl = r.getContext(), prev = r.getRenderTarget(), ac = r.autoClear, b = new Uint8Array(16);
      const dt = new T.DepthTexture(2, 2, T.FloatType, undefined, undefined, undefined, T.LinearFilter, T.LinearFilter), nn = { minFilter: T.NearestFilter, magFilter: T.NearestFilter };
      const a = new T.WebGLRenderTarget(2, 2, nn), out = new T.WebGLRenderTarget(4, 1, nn), g = new T.BufferGeometry(), sc = new T.Scene(), cam = new T.Camera();
      a.depthTexture = dt; g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
      const m1 = new T.ShaderMaterial({ vertexShader: 'void main() { gl_Position = vec4( position.xy, position.x, 1.0 ); }', fragmentShader: 'void main() { gl_FragColor = vec4( 1.0 ); }' });
      const m2 = new T.ShaderMaterial({ uniforms: { d: { value: dt } }, vertexShader: 'void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
        fragmentShader: 'precision highp sampler2DShadow; uniform sampler2DShadow d;\nvoid main() { float x = gl_FragCoord.x; gl_FragColor = vec4( texture( d, vec3( x < 1.0 ? 0.25 : x < 2.0 ? 0.5 : x < 3.0 ? 0.375 : 0.75, 0.5, 0.5 ) ) ); }' });
      const mesh = new T.Mesh(g, m1); mesh.frustumCulled = false; sc.add(mesh);
      let ok = false;
      try {
        r.autoClear = true; r.setRenderTarget(a); r.render(sc, cam);
        r.state.bindTexture(gl.TEXTURE_2D, r.properties.get(dt).__webglTexture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); r.state.unbindTexture();
        mesh.material = m2; r.setRenderTarget(out); r.render(sc, cam); r.readRenderTargetPixels(out, 0, 0, 4, 1, b);
        ok = gl.getError() === 0 && b[0] <= 2 && Math.abs(b[4] - 128) <= 3 && Math.abs(b[8] - 64) <= 3 && b[12] >= 253;
      } catch (_) {}
      this.shProbed = Array.from(b.filter((_, i) => i % 4 === 0));
      r.setRenderTarget(prev); r.autoClear = ac; a.dispose(); out.dispose(); g.dispose(); m1.dispose(); m2.dispose();
      return this.shOk = ok;
    }

    // A shadow map drawn again only when what it holds would change: its light's place and reach, or anything cast into it
    // (each caster's place, shape, paint, material, whether it shows; a buffer's points compared as they'd be sent, so one
    // filled again the same changes nothing). Still not drawn now and then: while the camera moves, or within a second of
    // a map's casters changing, every map is drawn every picture as before (drawn only now and then, the odd picture was
    // heavy and the motion lurched, issue 37); only when all is still (waiting at the start, paused, a menu) are they kept.
    shadowSkip() {
      const r = this.r, sm = r.shadowMap, all = sm.render.bind(sm), HOLD = 1000, cm = new Float64Array(16), gens = new WeakMap();
      // (the track's see-through faces are drawn twice over, their depths and then their colours (matTD): in a map of depths once says it all.
      // There is none yet as the older shader's sky, for its reflections, is drawn while the view is being made)
      const draw = (...a) => { const m = this.matTD; if (!m) return all(...a); m.visible = false; try { all(...a); } finally { m.visible = true; } };
      const N = this.shN = { drawn: 0, kept: 0 };   // (for measuring)
      let camAt = -1e9;
      // (an attribute's content as numbered: a new number only when what is sent differs from what was last seen)
      const gen = (a, n) => {
        const b = a.isInterleavedBufferAttribute ? a.data : a, A = b.array;
        let g = gens.get(b); if (!g) gens.set(b, g = { v: -1, n: 0, c: null, len: -1 });
        if (g.v === b.version) return g.n;
        g.v = b.version; n = a.isInterleavedBufferAttribute ? A.length : Math.min(n, A.length);
        let same = g.len === n; if (same) { const c = g.c; for (let i = 0; i < n; i++) if (A[i] !== c[i]) { same = false; break; } }
        if (!same) { g.n++; if (!g.c || g.c.length < n) g.c = new A.constructor(n); g.c.set(A.subarray(0, n)); g.len = n; }
        return g.n;
      };
      const sig = (L, scene, cam, out) => {
        let k = 0; const sh = L.shadow, put = x => { out[k++] = x; };
        sh.updateMatrices(L);   // (as the renderer will: its matrix and frustum)
        for (const x of sh.matrix.elements) put(x);
        put(sh.mapSize.x); put(sh.mapSize.y); put(cam.layers.mask); put(sm.type);
        for (const p of r.clippingPlanes) { put(p.normal.x); put(p.normal.y); put(p.normal.z); put(p.constant); }
        const F = sh.getFrustum();
        // (what the renderer's shadow pass draws: visible, in the camera's layers, casting, in the map's frustum)
        const walk = o => {
          if (!o.visible) return;
          if (o.layers.test(cam.layers) && (o.isMesh || o.isLine || o.isPoints) && o.castShadow && (!o.frustumCulled || F.intersectsObject(o))) {
            const g = o.geometry, d = g.drawRange, n = g.index ? Infinity : d.start + d.count;
            put(o.id); put(g.id); put(d.start); put(d.count); put(o.isInstancedMesh ? o.count : -1);
            for (const x of o.matrixWorld.elements) put(x);
            for (const m of Array.isArray(o.material) ? o.material : [o.material]) { put(m.id); put(m.version); put(m.visible ? 1 : 0); put(m.side); }
            const dm = o.customDepthMaterial; if (dm) { put(dm.id); put(dm.version); }
            for (const q of g.groups) { put(q.start); put(q.count); put(q.materialIndex); }
            for (const a of ['position', 'pat', 'nocast']) { const at = g.attributes[a]; put(at ? gen(at, n * at.itemSize) : -1); }   // (what the depth passes read: depthNoSee)
            if (g.index) put(gen(g.index, Infinity));
            if (o.isInstancedMesh) put(gen(o.instanceMatrix, o.count * 16));
          }
          for (const c of o.children) walk(c);
        };
        walk(scene);
        out.length = k; return out;
      };
      sm.render = (lights, scene, cam) => {
        if (!sm.enabled || !sm.autoUpdate && !sm.needsUpdate || !lights.length) return draw(lights, scene, cam);
        const now = performance.now(), go = [];
        if (cam === this.cam) { const e = cam.matrixWorld.elements; let mv = false; for (let i = 0; i < 16; i++) if (e[i] !== cm[i]) { cm[i] = e[i]; mv = true; } if (mv) camAt = now; }
        for (const L of lights) {
          const sh = L.shadow; if (!sh || !sh.autoUpdate && !sh.needsUpdate) continue;
          if (now - camAt < HOLD) { L.userData.shSig = null; go.push(L); N.drawn++; continue; }   // (drawn whatever is in it: not asked. Once the camera stands, all counts as changed)
          const u = L.userData, s = sig(L, scene, cam, u.shNext || (u.shNext = [])), was = u.shSig;
          let chg = !was || sh.map === null || sh.map !== u.shMap || s.length !== was.length;
          if (!chg) for (let i = 0; i < s.length; i++) if (s[i] !== was[i]) { chg = true; break; }
          if (chg) u.shAt = now;
          if (chg || now - u.shAt < HOLD) { go.push(L); u.shNext = was; u.shSig = s; N.drawn++; }
          else { sh.needsUpdate = false; N.kept++; }
        }
        const P = this.prof; if (!go.length) sm.needsUpdate = false; else if (P && P.on) P.lights(go, draw, scene, cam); else draw(go, scene, cam);
        for (const L of go) L.userData.shMap = L.shadow.map;
      };
    }

    // Your best run on each track, raced again as a see-through ghost car. While you drive, the car's place is
    // kept for every tick of the race clock (state.game_frame: it starts with the throttle); a run that reaches the
    // finish faster than the one kept replaces it (localStorage 'stunts-ghost:TRACK': the frame count, then 12
    // floats a tick). From the next start on that track, the ghost drives it, in step with the clock.
    ghostLap(race, cars, cur, prev, a) {
      if (!this.ghostBuf) {
        // (a see-through car in its own colours: only its nearest surface shows, as a depth-only pass goes first; no
        // wheel or far side seen through its body)
        this.ghostBuf = new DynBuf(new T.MeshBasicMaterial({ vertexColors: true, color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false, fog: false, side: T.DoubleSide }));
        this.ghostBuf.solid = true; this.ghostBuf.mesh.renderOrder = 5; this.scene.add(this.ghostBuf.mesh);
        this.ghostDepth = new T.Mesh(this.ghostBuf.mesh.geometry, new T.MeshBasicMaterial({ colorWrite: false, side: T.DoubleSide }));
        this.ghostDepth.renderOrder = 4; this.ghostDepth.frustumCulled = false; this.scene.add(this.ghostDepth);
        this.ghost = { track: null, best: null, run: null };
      }
      const G = this.ghost, gb = this.ghostBuf, D = this.D << 4, S = this.S;
      gb.mesh.visible = this.ghostDepth.visible = false;
      const replay = this.mem[D + S.game_replay_mode] !== 0;
      if (!race) { G.run = null; this.ghostAvail = false; return; }
      // (the replay screen, after a crash or Esc: the run so far is kept, and taken up again where driving goes on)
      if (replay && S.byte_43966 != null && this.mem[D + S.byte_43966] === 0) G.run = null;   // (another race's replay, loaded)
      if (replay || !cur.gf && cur.gf !== 0) return;
      let track = ''; for (let i = 0; i < 8; i++) { const c = this.mem[D + S.gameconfig + 13 + i]; if (!c) break; track += String.fromCharCode(c); }
      // (a ghost belongs to the track as it is, not its name: one built again or brought in under the same name has its
      // own, and the times in the track's high score file, which come with it from elsewhere, say nothing of a ghost)
      { const e = (this.rw(S.td14_elem_map_main + 2) << 4) + this.rw(S.td14_elem_map_main), t = (this.rw(S.td15_terr_map_main + 2) << 4) + this.rw(S.td15_terr_map_main);
        let h = 0x811c9dc5; for (const a of [e, t]) for (let i = 0; i < 901; i++) h = Math.imul(h ^ this.mem[a + i], 0x01000193);
        track = track.toUpperCase() + ':' + (h >>> 0).toString(36); }
      if (track !== G.track) {
        G.track = track; G.best = null; G.score = Infinity; G.car = null;
        // (on unless you turned it off: G's choice is remembered)
        this.ghostOn = (() => { try { return localStorage.getItem('stunts-ghost-on') !== '0'; } catch (_) { return true; } })();
        // (the ghost and the car that drove it, as it looked (the ghost is that car whichever one you drive now), from
        // this browser's ghost store; it arrives a moment later, and a faster run of this race since keeps its place)
        ghostGet(track).then(v => {
          if (!v || G.track !== track || v.score >= G.score) return;
          G.best = v.best; G.score = v.score;
          G.car = v.car ? { prims: v.car.map(q => ({ tri: Float32Array.from(q.t), c: q.c, pat: q.p, rank: 0, one: 0, cull2: 0 })) } : null;
        });
      }
      const avail = !!G.best; this.ghostAvail = avail;
      const me = cars.find(o => this.carIdx && this.carIdx.get(o.ptr) === 2);
      // (the in-car camera, the default: the car itself isn't drawn; its place from the game's state instead, and its
      // shape and paint from the race's set-up)
      const meW = me ? me.Wm : cur.me, who = me || { ptr: this.rw(S.trkObjectList + 2 * 14 + 4), paint: this.mem[D + S.gameconfig + 4] };
      HEAD.p.value.w = 0;
      if (TOD === 'night' && me) { const M = me.Wm; HEAD.p.value.set(M[3], M[7] + 60, M[11], 1); HEAD.d.value.set(-M[2], -M[6] - 0.05, -M[10]).normalize(); }
      const gf = cur.gf, flag = this.mem[D + ((S.state + 0x152 + this.O.cs(0xC9)) & 0xFFFF)];
      // this run: started again (the clock went back), recorded tick by tick, kept if it finished fastest
      // (a restart (the clock back near 0): a new run; driving on from an earlier moment in the replay screen: the run
      // cut back to there and recorded on from it)
      if (!G.run || gf < G.run.last && gf < 3) G.run = { m: [], last: gf, done: gf > 40 };   // (begun late: a replay loaded and driven on from its end)
      else if (gf < G.run.last) { G.run.m.length = gf + 1; G.run.last = gf; G.run.done = false; }
      // (no ghost of a race at the slow simulation speed, whose steps are twice as long, nor of one taken up from a loaded replay's end, whose way there was never seen)
      const slow = S.framespersec != null && this.rw(S.framespersec) !== 20;
      if (slow || gf > G.run.last + 40) G.run.done = true;
      if (meW && !G.run.done && gf > 0) { G.run.m[gf] = meW.slice(); G.run.last = gf; }
      if (flag === 3 && !G.run.done && G.run.m.length > 20) {
        G.run.done = true;
        // (kept when its official time is the best: the finish frame and the penalty for any part of the track skipped)
        // (not a run taken up again from an earlier moment, with the page's rewind (Q) or the Replay Menu's Continue Driving:
        // the game marks it continued (byte_43966 & 2) and keeps its time out of the high scores, and no ghost comes of it
        // either; issue 18)
        const n = G.run.m.length, score = n + (this.rw(S.state + 330) || 0), continued = S.byte_43966 != null && (this.mem[D + S.byte_43966] & 2) !== 0;
        if (!continued && (!G.best || score < G.score)) {
          const out = new Float32Array(1 + n * 12); out[0] = n;
          let last = G.run.m.find(x => x) || new Array(12).fill(0);
          for (let i = 0; i < n; i++) { if (G.run.m[i]) last = G.run.m[i]; out.set(last, 1 + i * 12); }
          G.best = out; G.score = score;
          let prims = null;
          {
            const sh = this.shape(who.ptr, who.paint); prims = sh.prims.filter(p => p.pat !== 0 && p.tri.length).map(p => ({ t: Array.from(p.tri, x => Math.round(x * 10) / 10), c: p.c, p: p.pat }));
            G.car = { prims: prims.map(q => ({ tri: Float32Array.from(q.t), c: q.c, pat: q.p, rank: 0, one: 0, cull2: 0 })) };
          }
          ghostSet(track, { best: out, score, car: prims });   // (every track's best run kept, in this browser)
        }
      }
      // the ghost, in step with the clock (eased between ticks as the cars are)
      const B = G.best; if (!B || !meW || !this.ghostOn || !avail || slow) return;
      const n = B[0], t = (prev && prev.gf != null ? prev.gf + (gf - prev.gf) * a : gf);
      if (t <= 0 || t >= n - 1) return;
      const i = Math.floor(t), f = t - i, M = new Array(12);
      for (let k = 0; k < 12; k++) M[k] = B[1 + i * 12 + k] * (1 - f) + B[1 + (i + 1) * 12 + k] * f;
      // (not while the camera is inside it: the in-car camera at the start, the ghost where you are)
      const bb = this.shape(who.ptr, who.paint).bb, cp = this.camPos;
      if (bb && cp) { const dx = cp.x - M[3], dy = cp.y - M[7], dz = cp.z - M[11], x = M[0] * dx + M[4] * dy + M[8] * dz, y = M[1] * dx + M[5] * dy + M[9] * dz, z = -(M[2] * dx + M[6] * dy + M[10] * dz), e = 12;
        if (x > bb[0] - e && x < bb[3] + e && y > bb[1] - e && y < bb[4] + e && z > bb[2] - e && z < bb[5] + e) return; }
      gb.fill(this, [{ ptr: who.ptr, paint: who.paint, ghost: true, sh: G.car || undefined }], () => M, false);
      gb.mesh.visible = this.ghostDepth.visible = true;
    }

    // A car's place as the drawn car's would be (an object's Wm: rows of a 3x4, in the page's world), from the game's own
    // state (state.playerstate, the opponent's after it: car_posWorld1 in 1/64 units, car_rotate in 1/1024 turns: yaw, pitch,
    // roll), for when the car isn't drawn: yours from the in-car camera, the opponent's far off. (Matched against the drawn
    // car: within a hundredth on the rotation; set on the road as it is, .raw: the game's own place.) ci: 2 yours, 3 theirs.
    carFromState(ci) {
      const D = this.D << 4, st = this.S.state + 0x152 + (ci - 2) * this.O.car, m = this.mem, b = o => m[D + ((st + o) & 0xFFFF)];
      const l32 = o => b(o) | b(o + 1) << 8 | b(o + 2) << 16 | b(o + 3) << 24, s16 = o => ((b(o) | b(o + 1) << 8) << 16) >> 16, K = Math.PI / 512;
      // (read while the game runs on: read again till two readings agree, never a value half written)
      const read = () => [l32(0), l32(4), l32(8), s16(0x18), s16(0x1A), s16(0x1C)];
      let v = read();
      for (let k = 0; k < 4; k++) { const w = read(); if (w.every((x, i) => x === v[i])) break; v = w; }
      const R = new T.Matrix4().makeRotationY(v[3] * K).multiply(new T.Matrix4().makeRotationX(v[4] * K)).multiply(new T.Matrix4().makeRotationZ(-v[5] * K)).elements;
      const raw = [R[0], R[4], R[8], v[0] / 64, R[1], R[5], R[9], v[1] / 64, R[2], R[6], R[10], -v[2] / 64], hi = this.rw(this.S.trkObjectList + ci * 14 + 4), ws = this.wheelState(ci);
      return Object.assign(this.onRoad({ rest: hi ? this.wheelRest(hi, 0) : { lo: 0 } }, raw, ws.out, ws.on), { raw });
    }

    // OG mode: the ghost alone, drawn at the original's 320x200 from its own camera, hidden behind the scenery (the
    // scene's depth first, nothing coloured), then laid on the original picture here on the graphics chip: this canvas sits
    // over the page's picture in OG mode (main.js) and shows only the ghost, the original's see-through way (every other
    // pixel, a checkerboard), only where the 3D view is (ogMask: the worker marks it, not the dashboard over it). Nothing
    // is read back: a picture copied back from the graphics chip made the page wait for it, and stalled a phone
    ogGhostDraw() {
      if (!this.ghostBuf || !this.ghostBuf.mesh.visible || !this.ogMask) return;
      const r = this.r, sc = this.scene, gm = this.ghostBuf.mesh;
      if (!this.ogRT) {
        this.ogRT = new T.WebGLRenderTarget(320, 200, { minFilter: T.NearestFilter, magFilter: T.NearestFilter }); this.ogRT.texture.encoding = T.sRGBEncoding;   // (the shapes' colours are kept linear: back to the palette's)
        this.ogDepthMat = new T.MeshBasicMaterial({ colorWrite: false, side: T.DoubleSide });
        this.ogGhostMat = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, fog: false });   // (flat: the palette's colours)
        this.ogMaskTex = new T.DataTexture(new Uint8Array(64000), 320, 200, T.LuminanceFormat); this.ogMaskTex.minFilter = this.ogMaskTex.magFilter = T.NearestFilter;
        this.ogLayMat = new T.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: false,
          uniforms: { ghost: { value: this.ogRT.texture }, mask: { value: this.ogMaskTex } },
          vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
          // (game pixel x, y with y down; the mask's rows as the page has them, top down, its bytes 0 or 1; the ghost's stored as drawn, its
          // bytes already the palette's colours: out as they are)
          fragmentShader: `uniform sampler2D ghost; uniform sampler2D mask; varying vec2 vUv;
            void main() {
              vec2 p = floor(vec2(vUv.x * 320.0, (1.0 - vUv.y) * 200.0));
              vec4 g = texture2D(ghost, (vec2(p.x, 199.0 - p.y) + 0.5) / vec2(320.0, 200.0));
              if (g.a < 0.5 || texture2D(mask, (p + 0.5) / vec2(320.0, 200.0)).r < 0.002 || mod(p.x + p.y, 2.0) > 0.5) discard;
              gl_FragColor = vec4(g.rgb, 1.0);
            }` });
        this.ogLay = new T.Mesh(new T.PlaneGeometry(2, 2), this.ogLayMat); this.ogLay.frustumCulled = false;
        this.ogLayScene = new T.Scene(); this.ogLayScene.add(this.ogLay); this.ogLayCam = new T.Camera();
      }
      // (the ghost drawn once per game frame: the original's picture it is laid on changes 20 times a second)
      if (this.ogGhostSeq !== this.seq) {
        this.ogGhostSeq = this.seq;
        const vis = sc.children.map(c => c.visible), mat = gm.material, sm = r.shadowMap.autoUpdate, bgc = sc.background;
        const cc = r.getClearColor(new T.Color()), ca = r.getClearAlpha();
        r.shadowMap.autoUpdate = false; sc.background = null;
        r.setRenderTarget(this.ogRT); r.setClearColor(0x000000, 0); r.clear();
        gm.visible = this.ghostDepth.visible = false; sc.overrideMaterial = this.ogDepthMat;
        r.render(sc, this.cam);
        sc.overrideMaterial = null; sc.children.forEach(c => { c.visible = c === gm; }); gm.material = this.ogGhostMat;
        r.render(sc, this.cam);
        gm.material = mat; sc.children.forEach((c, i) => { c.visible = vis[i]; });
        sc.background = bgc; r.shadowMap.autoUpdate = sm; r.setClearColor(cc, ca); r.setRenderTarget(null);
        this.ogMaskTex.image.data.set(this.ogMask); this.ogMaskTex.needsUpdate = true;
      }
      // laid on the 4:3 picture, centred in this (wider) canvas
      const sz = r.getSize(new T.Vector2()), w = sz.y * 4 / 3;
      r.setViewport((sz.x - w) / 2, 0, w, sz.y); r.render(this.ogLayScene, this.ogLayCam); r.setViewport(0, 0, sz.x, sz.y);
      this.ogGhost = true;
    }

    // A crash: a low-poly explosion instead of the original's 2D one: a burst of flat triangles (fire
    // colours, then a little dark smoke) thrown out and falling, and triangle flames rising from the wreck for
    // as long as the car is crashed (state's car_crashBmpFlag 1). Triangles face the camera.
    explosions(now, race, camWorld) {
      const X = this.boomFx || (this.boomFx = (() => {
        const N = 3000, g = new T.BufferGeometry();
        g.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 9), 3).setUsage(T.DynamicDrawUsage));
        g.setAttribute('color', new T.BufferAttribute(new Float32Array(N * 9), 3).setUsage(T.DynamicDrawUsage));
        const mesh = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, fog: false }));
        mesh.frustumCulled = false; this.scene.add(mesh);
        return { N, g, mesh, parts: [], cars: {}, t: now };
      })());
      // (a crash or a splash come upon in a replay that stands, or jumped into: as it was some time after, the car crumpled, the fire over it; its
      // first moment would stand there else, all of it in one place)
      if (race && !X.late) {
        const at = o => this.mem[((this.D << 4) + ((this.S.state + o) & 0xFFFF))], g = this.rw(this.S.state + GAME_FRAME);
        const back = g + 20 < (X.gf || 0);   // (gone back within the same crash: what there is of it is dropped below, so it is come upon anew)
        if (this.mem[(this.D << 4) + this.S.game_replay_mode] && (this.fx.still || ((g - (X.gf || 0)) & 0xFFFF) > 8) && [2, 3].some(ci => { const f = at(0x152 + (ci - 2) * this.O.car + this.O.cs(0xC9)); return f === 1 && (back || !X.cars[ci]) || f === 2 && (back || !(X.splash && X.splash[ci])); })) {
          X.late = true; X.t = now - 2000; for (let i = 39; i >= 0; i--) this.explosions(now - i * 50, race, camWorld); X.late = false; return;
        }
      }
      const dt = Math.min(0.1, Math.max(0, (now - X.t) / 1000)); X.t = now;
      // (a restart, or a new race: the game's frame counter goes back; nothing of the last one's crash stays)
      const gfr = this.rw(this.S.state + GAME_FRAME);
      if (!race || gfr + 20 < (X.gf || 0)) { X.parts = []; X.cars = {}; X.splash = {}; X.ripples = []; }
      RIPPLE.value.forEach((r, i) => { const q = (X.ripples || [])[i], age = q ? (now - q.t0) / 1000 : 99; r.set(q ? q.x : 0, q ? q.z : 0, age, q && age < 6 ? 1 : 0); });
      X.gf = race ? gfr : 0;
      const D = this.D << 4, rnd = (a, b) => a + Math.random() * (b - a);
      const FIRE = [[1, 0.93, 0.35], [1, 0.62, 0.1], [0.95, 0.3, 0.06], [0.85, 0.12, 0.04]].map(lin), SMOKE = lin([0.22, 0.2, 0.2]), SPLASH = [[1, 1, 1], [0.75, 0.9, 1], [0.35, 0.6, 0.95]].map(lin);
      X.splash = X.splash || {};
      if (race) for (const ci of [2, 3]) {
        // (car_crashBmpFlag: 1 a crash, the original's cracked windscreen; 2 sinking in water; 3 the race over: only 1 explodes)
        const st = this.S.state + 0x152 + (ci - 2) * this.O.car, flag = this.mem[D + ((st + this.O.cs(0xC9)) & 0xFFFF)], crashed = flag === 1;
        const rl = o => { const a = D + ((st + o) & 0xFFFF); return this.mem[a] | (this.mem[a + 1] << 8) | (this.mem[a + 2] << 16) | (this.mem[a + 3] << 24); };
        if (flag === 2) {   // into the water: a splash, once (white and water-blue triangles thrown up, falling back)
          if (!X.splash[ci]) {
            X.splash[ci] = true;
            const sp0 = new T.Vector3(rl(0) / 64, rl(4) / 64 + 4, -rl(8) / 64);
            X.ripples = (X.ripples || []).concat([{ x: sp0.x, z: sp0.z, t0: now }]).slice(-2);
            for (let i = 0; i < 160; i++) {
              const ring = i >= 110, a = rnd(0, 2 * Math.PI), up = ring ? rnd(0.15, 0.4) : rnd(0.7, 1), sp = ring ? rnd(120, 260) : rnd(160, 520);
              X.parts.push({ p: sp0.clone().add(new T.Vector3(rnd(-20, 20), 0, rnd(-20, 20))), v: new T.Vector3(Math.cos(a) * Math.sqrt(1 - up * up) * sp, up * sp, Math.sin(a) * Math.sqrt(1 - up * up) * sp),
                g: 520, life: rnd(0.6, 1.4), age: -rnd(0, 0.12), size: rnd(5, 16), rot: rnd(0, 6.3), spin: rnd(-6, 6), c: SPLASH[(Math.random() * 3) | 0], keep: true });
            }
          }
          delete X.cars[ci]; continue;
        }
        X.splash[ci] = false;
        if (!crashed) { delete X.cars[ci]; continue; }
        const pos = new T.Vector3(rl(0) / 64, rl(4) / 64 + 10, -rl(8) / 64);
        let c = X.cars[ci];
        if (!c) {
          const da = rnd(0, 2 * Math.PI);
          c = X.cars[ci] = { pos, flame: 0, t0: now, seed: rnd(0, 1000), dx: Math.cos(da), dz: Math.sin(da) };
          for (let i = 0; i < 170; i++) {   // the burst
            const smoke = i > 150, a = rnd(0, 2 * Math.PI), up = rnd(0.15, 1), sp = smoke ? rnd(30, 90) : rnd(90, 560);
            X.parts.push({ p: pos.clone(), v: new T.Vector3(Math.cos(a) * Math.sqrt(1 - up * up) * sp, up * sp * (smoke ? 1.4 : 1), Math.sin(a) * Math.sqrt(1 - up * up) * sp),
              g: smoke ? -15 : 420, life: smoke ? rnd(0.9, 1.7) : rnd(0.4, 1.5), age: smoke ? -rnd(0.1, 0.4) : 0, size: smoke ? rnd(12, 24) : rnd(5, 20), smoke, rot: rnd(0, 6.3), spin: rnd(-6, 6), c: FIRE[(Math.random() * 4) | 0] });
          }
        }
        c.pos.copy(pos);
        // flames over the wreck
        // (many small flames licking up over the whole car, and a column of dark smoke rising from them)
        c.flame += dt * 150;
        while (c.flame >= 1) {
          c.flame -= 1;
          if (Math.random() < 0.22) { X.parts.push({ p: pos.clone().add(new T.Vector3(rnd(-25, 25), rnd(40, 80), rnd(-25, 25))), v: new T.Vector3(rnd(-10, 10), rnd(60, 110), rnd(-10, 10)), g: -25,
            life: rnd(1.4, 2.6), age: 0, size: rnd(9, 18), smoke: true, rot: rnd(0, 6.3), spin: rnd(-2, 2) }); continue; }
          X.parts.push({ p: pos.clone().add(new T.Vector3(rnd(-45, 45), rnd(-8, 30), rnd(-45, 45))), v: new T.Vector3(rnd(-18, 18), rnd(80, 190), rnd(-18, 18)), g: -20,
            life: rnd(0.25, 0.6), age: 0, size: rnd(3, 8), flame: true, rot: rnd(0, 6.3), spin: rnd(-5, 5) });
        }
      }
      if (race && FX.dust && dt > 0 && !X.late) this.wheelDust(X, dt, rnd);
      if (!race) { X.cars = {}; X.splash = {}; }
      // move, age, drop the dead
      if (dt > 0) X.parts = X.parts.filter(q => { q.age += dt; if (q.age < 0) return true; q.v.y -= q.g * dt; q.p.addScaledVector(q.v, dt); q.rot += q.spin * dt; return q.age < q.life; }).slice(-X.N);
      // triangles facing the camera
      const e = camWorld.elements, dim = LIT && LIT.on ? LIT.P.dim : null, L = X.as;
      // (the race stands and nothing else changed: as they lie in their buffers)
      if (dt === 0 && L && L.parts === X.parts && L.k === X.parts.length && L.dim === dim && L.dust === FX.dust && L.boom === FX.boom && L.e.every((v, i) => v === e[i])) { X.mesh.visible = L.n > 0; return; }
      const R = new T.Vector3(e[0], e[1], e[2]), U = new T.Vector3(e[4], e[5], e[6]);
      const P = X.g.attributes.position.array, C = X.g.attributes.color.array;
      let n = 0;
      for (const q of X.parts) {
        if (q.age < 0 || !(q.dust ? FX.dust : FX.boom)) continue;   // (dust switched off while the race stands: gone at once)
        const f = q.age / q.life, s = q.size * (q.smoke ? 0.6 + f * 0.6 : q.puff ? (0.5 + f) * Math.min(1, (1 - f) * 3) : 1 - f * 0.75);
        const col = q.smoke ? SMOKE : q.flame ? FIRE[Math.min(3, (f * 4) | 0)] : q.keep || f <= 0.7 ? q.c : FIRE[3];   // (splash drops keep their colour)
        const dm = dim && (q.smoke || q.keep) ? dim : null, cr = dm ? col[0] * dm[0] : col[0], cg = dm ? col[1] * dm[1] : col[1], cb = dm ? col[2] * dm[2] : col[2];   // (after sunset dust, spray and smoke in the dark; fire gives its own light)
        for (let k = 0; k < 3; k++) {
          const a = q.rot + k * 2.0944, cx = Math.cos(a) * s, sy = Math.sin(a) * s, o = n * 9 + k * 3;
          P[o] = q.p.x + R.x * cx + U.x * sy; P[o + 1] = q.p.y + R.y * cx + U.y * sy; P[o + 2] = q.p.z + R.z * cx + U.z * sy;
          C[o] = cr; C[o + 1] = cg; C[o + 2] = cb;
        }
        n++;
      }
      X.g.setDrawRange(0, n * 3); if (n) for (const a of [X.g.attributes.position, X.g.attributes.color]) { a.updateRange.count = n * 9; a.needsUpdate = true; }   // (only those there are)
      X.as = { parts: X.parts, k: X.parts.length, dim, dust: FX.dust, boom: FX.boom, e: e.slice(0, 12), n };
      X.mesh.visible = n > 0;   // (off in the Effects menu: still worked out, the car crumples as it keeps them; the original's own explosion drawn instead, hires-capture.js)
    }

    // the scenery's ground colour (skybox_grd_color, a palette index), linear
    groundColor() {
      const c = this.rw(this.S.skybox_grd_color) & 255, p = this.pal;
      return new T.Color(p[c * 3] / 63, p[c * 3 + 1] / 63, p[c * 3 + 2] / 63).convertSRGBToLinear();
    }

    // The track menu's overview in 3D: the whole track (the static meshes) on its land under the scenery's
    // sky and horizon, seen from above and slowly circled. Shown in the 4:3 frame like the menu around it.
    // The track screen's light: the hour and the weather the Effects menu shows (not the next race's, where each race has its own). Off and
    // Clear: none, the map as it always was. 0: the shaders are being written for the one or the other, the last picture stands till they are made
    mapHour(now) {
      const L = root.StuntsLight, W = root.StuntsWeather, w = LEAN ? W.want(FX) : 'clear', was = L.writes; let h = LEAN ? L.want(FX) : 'original'; if (h === 'original' && w !== 'clear') h = 'day';
      const on = !!L.HOURS[h]; if (on && (L.name !== h || W.name !== w)) { W.set(w); L.set(h); if (was !== L.writes) this.prewarm(true); }
      if (this.pvWrites !== L.writes) { this.pvWrites = L.writes; if (this.pvT0 != null) this.pvHold = now; }
      if (this.pvHold) { if (this.pvT0 != null && !this.early.done() && now - this.pvHold < 5000) return 0; this.pvHold = 0; }
      return on ? L : null;
    }

    // The intro's stars (hires-capture.js): fixed to the logo, so they move as it does between two of the game's pictures;
    // behind everything, one of the game's dots large, each in the colour the game gives it in this picture
    introStars(cur, ease) {
      const S = cur.stars, o = S && cur.objs[0]; if (!o) { if (this.starPts) this.starPts.visible = false; return; }
      let P = this.starPts;
      if (!P) {
        const g = new T.BufferGeometry(); for (const k of ['position', 'color']) g.setAttribute(k, new T.BufferAttribute(new Float32Array(300), 3));
        P = this.starPts = new T.Points(g, new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { px: { value: 4 } },
          vertexShader: 'attribute vec3 color; uniform float px; varying vec3 vC; void main() { vec4 p = modelViewMatrix * vec4( position, 1.0 ); gl_Position = projectionMatrix * p; gl_Position.z = 0.0; if ( p.z > -200.0 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); gl_PointSize = px; vC = color; }',
          fragmentShader: 'varying vec3 vC; void main() { gl_FragColor = vec4( vC, 1.0 ); }' }));
        P.frustumCulled = false; P.matrixAutoUpdate = false; P.renderOrder = -1; this.scene.add(P);
      }
      if (P.userData.of !== S) {
        P.userData.of = S; const a = P.geometry.attributes, n = S.length / 4, p = this.pal;
        for (let i = 0; i < n; i++) { a.position.setXYZ(i, S[i * 4], S[i * 4 + 1], -S[i * 4 + 2]); const c = S[i * 4 + 3] * 3; a.color.setXYZ(i, p[c] / 63, p[c + 1] / 63, p[c + 2] / 63); }
        a.position.needsUpdate = a.color.needsUpdate = true; P.geometry.setDrawRange(0, n);
      }
      const M = ease(o), l = [0, 1, 2].map(k => Math.hypot(M[k], M[k + 4], M[k + 8]) || 1);   // (its turn and place, without its size)
      P.matrix.set(M[0] / l[0], M[1] / l[1], M[2] / l[2], M[3], M[4] / l[0], M[5] / l[1], M[6] / l[2], M[7], M[8] / l[0], M[9] / l[1], M[10] / l[2], M[11], 0, 0, 0, 1);
      P.matrixWorldNeedsUpdate = true; P.material.uniforms.px.value = this.r.getContext().drawingBufferHeight / 200; P.visible = true;
    }

    renderPreview(now) {
      this.introView = false; if (this.starPts) this.starPts.visible = false;
      const B = this.worldBox;
      if (!B) return false;
      // (Detailed models, or the light by the hour, switched while the overview is up: its pieces made again, from the copy)
      if (this.pvMem && this.madeFor !== this.madeWith()) { const m = this.mem; this.mem = this.pvMem; this.shapeMemo = new Map(); try { this.buildWorld(); } finally { this.mem = m; this.shapeMemo = null; } }
      const hr = this.mapHour(now); if (hr === 0) return true;
      for (let i = 0; i < NROOF; i++) ROOF.a.value[i].set(1, 1, 0, 0);   // (no tunnel shade from the last race on this overview)
      ROOF.u.value.set(1, 1, 0, 0);
      if (this.carSuns) this.carSunsAt(false, [], null, SUN_DIR.value);   // (nor the cars' shadows)
      LOOK.pan.value.set(0, 0);   // (nor its speed in the fence's netting)
      LOOK.water.value = 0;   // (nor its waves, standing as they were: the water smooth, as before any race)
      root.StuntsWeather.still(); for (const v of [...CAR_P.value, ...root.StuntsLight.U.liCarH.value]) v.w = 0;   // (nor its weather, nor the dark under its cars)
      this.domeEased = false;   // (its own sky colours: the next race's are put straight in, not eased from these)
      if (this.marks) { const X = this.marks; X.n = 0; X.head = 0; X.last.clear(); X.g.setDrawRange(0, 0); X.mesh.visible = false; }   // (no tyre marks from the last race)
      if (this.pvT0 == null) { this.pvT0 = this.pvLast = now; this.pvAuto = 0; this.pvZoom = this.pvZoomTo = 1; this.pvHov = this.pvHovTo = 0; this.pvEl = this.pvElTo = null; this.pvDragAt = null; this.pvDragT = 0; }
      const k = this.wide || 1, box = this.asideAt || B, to = [(box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2, Math.max(this.asideAt ? 5000 : 2500, Math.hypot(box.x1 - box.x0, box.z1 - box.z0) / 2 + 600)];
      // (asideAt: where the road lies, with a random track up: looked at, not the middle of all the land. The eye goes over to it)
      if (!this.pvAt || !this.asideAt && !this.pvAside) this.pvAt = to; else { const q = 1 - Math.exp(-Math.min(100, now - this.pvLast) / 220); this.pvAt = this.pvAt.map((v, i) => v + (to[i] - v) * q); }
      const [cx, cz, r] = this.pvAt;
      // looking down el, the frame's centre a little below the view axis: more sky above, the horizon in view
      // the track midway between the title and the buttons, the skyline above it; as close as fits the frame's
      // width (the whole canvas, widescreen too) and the space between title and buttons
      // (?pv=el,shift,zoom tries another framing)
      const pv = (/[?&]pv=([-\d.,]+)/.exec(root.location.search) || [])[1], [el0, shift, zoom] = pv ? pv.split(',').map(Number) : [0.19, -0.1, 0.96];
      const fov = 54 * Math.PI / 180, f = 1 / Math.tan(fov / 2);
      LINE_PX.value = 0.1;
      // a turn in about 80 seconds; the pointer over the track (between the title and the buttons, moved in the
      // last few seconds) turns it instead, half a turn across the picture, and it stays where it was left
      const pt = this.pointer, dt = Math.min(100, now - this.pvLast); this.pvLast = now;
      if (this.pvEl == null) this.pvEl = this.pvElTo = el0;
      // dragged with the button held (over the track, between the title and the buttons): left and right turn it,
      // up and down tilt it; let go, and it turns on its own again from there
      const drag = pt && (pt.b & 1) && pt.y > 0.1 && pt.y < 0.82;
      if (drag && this.pvDragAt) {
        this.pvHovTo -= (pt.x - this.pvDragAt.x) * Math.PI * 1.5;
        this.pvElTo = Math.max(0.08, Math.min(0.53, this.pvElTo + (pt.y - this.pvDragAt.y) * 0.6));
      }
      this.pvDragAt = drag ? { x: pt.x, y: pt.y } : null;
      if (drag) this.pvDragT = now;
      if (!drag) this.pvAuto += dt * 0.00008;   // (turning on its own whenever it is not held)
      const ease = 1 - Math.exp(-dt / 180);
      this.pvHov += (this.pvHovTo - this.pvHov) * ease; this.pvEl += (this.pvElTo - this.pvEl) * ease;
      const el = this.pvEl + (this.pvAside || 0) * .2;   // (and seen a little more from above beside a box)
      this.pvZoom = (this.pvZoom || 1) + ((this.pvZoomTo || 1) - (this.pvZoom || 1)) * ease;
      // (asideTo: the share of the picture's width that a box of the page's covers at its right, trkrnd.js: the track stands in the middle of the rest, a little further off)
      const aside = this.pvAside = (this.pvAside || 0) + ((this.asideTo || 0) - (this.pvAside || 0)) * ease;
      const dist = zoom * this.pvZoom / (1 - aside * .45) * Math.max(2 * r * f / (4 / 3) / k / 1.5, 2 * r * Math.sin(el) * f / 0.8);
      const az = 0.7 + this.pvAuto + this.pvHov;
      const eye = new T.Vector3(cx + Math.sin(az) * Math.cos(el) * dist, B.y1 * 0.5 + Math.sin(el) * dist, cz + Math.cos(az) * Math.cos(el) * dist);
      const target = new T.Vector3(cx, B.y1 * 0.3, cz);
      this.cam.projectionMatrix.set(
        f / (4 / 3) / k, 0, aside, 0,
        0, f, shift, 0,
        0, 0, (FAR + NEAR) / (NEAR - FAR), 2 * FAR * NEAR / (NEAR - FAR),
        0, 0, -1, 0);
      this.cam.projectionMatrixInverse.copy(this.cam.projectionMatrix).invert();
      const camWorld = new T.Matrix4().lookAt(eye, target, new T.Vector3(0, 1, 0)).setPosition(eye);
      this.cam.matrixWorld.copy(camWorld); this.cam.matrixWorldInverse.copy(camWorld).invert();
      this.camPos = eye;
      // only the track and its land
      for (const h of this.hidden) { h.im.setMatrixAt(h.j, h.m); h.im.instanceMatrix.needsUpdate = true; }
      this.hidden = [];
      this.statics.visible = true; if (this.loStatics) this.loStatics.visible = true;
      for (const d of [this.dyn, this.dynCar, this.dynShadow, this.dynFlat, this.bgDyn, this.cloudDyn, this.dynCarSh]) if (d) d.fill(this, [], o => o.Wm, true);
      this.stage.visible = false; this.skyQuad.visible = false; if (this.clouds3) this.clouds3.show(false);   // (the last race's clouds: none over the map)
      this.cloudReg = null;
      const gc = this.pvGround || this.groundColor();
      this.ground.visible = true; this.ground.position.set(eye.x, 0, eye.z); this.ground.scale.set(FAR * 1.5, 1, FAR * 1.5);   // (out to the horizon's foot)
      this.groundMat.color.copy(gc); this.hemi.groundColor.copy(gc);
      // the land round the map a shade darker, the map standing out: a dark frame laid on the ground, its hole
      // the map's extent (all its tiles, half a tile past their centres)
      if (!this.pvFrame || this.pvFrame.userData.box !== this.mapBox) {
        if (this.pvFrame) { this.scene.remove(this.pvFrame); this.pvFrame.geometry.dispose(); }
        const b = this.mapBox, R = FAR * 2, sh = new T.Shape([new T.Vector2(-R, -R), new T.Vector2(R, -R), new T.Vector2(R, R), new T.Vector2(-R, R)]);
        sh.holes.push(new T.Path([new T.Vector2(b.x0, b.z0), new T.Vector2(b.x0, b.z1), new T.Vector2(b.x1, b.z1), new T.Vector2(b.x1, b.z0)]));
        // (gone where the haze is: past the land's end it lay over the horizon strip, a hazy band with a hard top edge)
        const fm = new T.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.28, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
        fm.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', '#include <fog_fragment>\n#ifdef USE_FOG\n  gl_FragColor.a *= 1.0 - smoothstep(fogNear, fogFar, fogDepth);\n#endif'); };
        this.pvFrame = new T.Mesh(new T.ShapeGeometry(sh).rotateX(Math.PI / 2), fm);
        this.pvFrame.userData.box = this.mapBox; this.pvFrame.frustumCulled = false; this.pvFrame.position.y = 0.5; this.scene.add(this.pvFrame);
      }
      this.pvFrame.visible = true;
      // sky, horizon and haze as in a race
      this.domeMat.uniforms.zenith.value.setRGB(0.24, 0.5, 0.88).convertSRGBToLinear();
      this.domeMat.uniforms.horizon.value.setRGB(0.78, 0.88, 0.97).convertSRGBToLinear(); this.domeMat.uniforms.useMid.value = 0;
      this.dome.position.copy(eye); this.dome.visible = true;
      for (const m of this.hd.values()) if (m) m.visible = false;
      this.stripOn = false; this.bandOn = false;
      if (USE_STRIP && this.natMesh && this.stripTex) {
        // the original's horizon strip, crisp, scrolled with the heading as the game does (1024 columns a turn,
        // column -heading at game x 0: measured against the game's own pictures in races)
        this.natMesh.visible = false;
        const fwd = target.clone().sub(eye).setY(0).normalize();
        this.horizonStrip(-Math.atan2(fwd.x, fwd.z) * 1024 / (2 * Math.PI), fwd);
      } else if (this.natMesh) {
        // (seen from high up: the horizon stands on the land, past the ground's far corners, in the haze)
        const hz = this.natMesh, s = FAR * 0.75 / 150000; hz.visible = true; hz.position.set(eye.x, 0, eye.z); hz.scale.set(-s, s, s);
        hz.material.uniforms.haze.value.copy(this.domeMat.uniforms.horizon.value).multiplyScalar(0.92).convertLinearToSRGB();
        hz.material.uniforms.foot.value = hz.material.uniforms.hazeAmt.value;   // (no hazier foot: no pale band between the hills and the land)
      }
      this.scene.fog.color.copy(this.domeMat.uniforms.horizon.value).multiplyScalar(0.92).convertLinearToSRGB();   // (sRGB, see above)
      this.scene.fog.near = 1e9; this.scene.fog.far = 2e9;   // (no haze on the overview: the land runs clear to the horizon)
      if (OG) {   // the original look: the scenery's flat sky colour, no haze but the subtle depth
        const c = this.pvSky || this.groundColor();
        this.setDepth(null);   // (the overview: no depth fade over the land)
        { const du = this.domeMat.uniforms, cs = c.clone().convertLinearToSRGB();
          du.horizon.value.copy(cs).lerp(new T.Color(1, 1, 1), 0.35).convertSRGBToLinear(); du.mid.value.copy(c);
          du.zenith.value.copy(cs).lerp(new T.Color(0.1, 0.3, 0.8), 0.6).convertSRGBToLinear(); du.useMid.value = 1; }
        this.scene.fog.near = 1e9; this.scene.fog.far = 2e9;
      }
      // sun shadows over the whole track
      // (by the hour: a race's own, drawn once, its shadows as long and as fine; hires-light.js)
      if (LIT) LIT.frame(this, !!hr); if (!hr && this.farAt) this.farFree();
      const sunDir = hr ? hr.dir.clone() : new T.Vector3(-0.36, 0.84, 0.4).normalize(), ext = Math.ceil(r * 1.05), sc = this.sun.shadow.camera, sh = this.sun.shadow;
      const focus = new T.Vector3(cx, 0, cz), look = eye.clone().lerp(target, 0.6).setY(0), far = eye.distanceTo(target);   // (look: the middle of the land seen)
      SUN_DIR.value.copy(sunDir);
      if (hr) { this.farSun(hr); root.StuntsWeather.land(this); root.StuntsWeather.falls(this, now, now, true); hr.U.weT.value = now / 1000 % 3600; const w = this.rw(this.S.skybox_wat_color) & 255, p = this.pal; REFL.waterC.value.setRGB(...lin([p[w * 3] / 63, p[w * 3 + 1] / 63, p[w * 3 + 2] / 63])); }
      else { this.sun.target.position.copy(focus); this.sun.position.copy(focus).addScaledVector(sunDir, 3 * ext); sh.bias = -0.00012 * 4000 / ext; sh.normalBias = Math.max(NB, 0.7 * 2 * ext / sh.mapSize.x); }   // (the offsets for this map's own steps: with those of whatever was shown before, a hill shaded itself in stripes)
      if (!hr && sc.right !== ext) { sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.near = ext * 1.2; sc.far = ext * 4.8; sc.updateProjectionMatrix(); }
      SH_FADE.value.set(1e9, 2e9); SH_RANGE.value = sc.far - sc.near;
      this.sun.target.updateMatrixWorld(); this.sun.updateMatrixWorld(); sh.autoUpdate = !hr;
      if (hr) { hr.U.liShT.value.z = 200; hr.U.liShT.value.w = 500; }   // (from up here a bridge's pillars throw shadows wide enough to see: without them only the stumps were left, a saw's edge along the road's)
      if (this.carSuns) this.mapNear(hr, look, far, sunDir);
      if (hr || this.pvZoom < 0.8) this.roofsAt([look], 0.5);   // (near enough to look into a tunnel: its shade; 0.5: not on the rim a half pipe's roof stands on, seen from above it was speckled with it)
      if (hr) { hr.lights(this, null, false, look.clone().sub(eye).divideScalar(700), false); for (const q of hr.U.liLamp.value) q.w *= hr.lampL && hr.lampL.length > 4 ? Math.min(1, Math.max(0, (9000 - far) / 4000)) : 1; hr.sky(this); root.StuntsWeather.U.weRoad.value = root.StuntsWeather.U.weSoft.value = 0; }   // (the four lamps nearest there; from far off all of them or none, not a few of a town's)
      if (this.grass) for (const g of this.grass) g.mesh.visible = false;
      this.r.autoClear = false; this.r.clear();
      this.domeMat.uniforms.sunDir.value.copy(sunDir);
      // (the water's reflection seen from this camera, every other frame: not the last race's)
      // (none in the first one: the shadow map it is drawn with comes with the picture itself, as in a race)
      if (REFL_ON && FX.refl && fxLow() < 1 && (!this.r.shadowMap.enabled || this.sun.shadow.map) && this.waterInView()) { if ((this.reflN = (this.reflN || 0) + 1) % 2 || !REFL.on.value || this.reflFor !== 'pv') { this.reflect(); this.reflFor = 'pv'; } } else REFL.on.value = 0;
      this.r.render(this.domeScene, this.cam);
      if (this.stripOn) this.r.render(this.stripScene, this.skyCam);
      this.giFrame();
      this.r.render(this.scene, this.cam);
      if (this.aoPass) this.aoPass.render(this.scene, this.cam, [this.dynShadow.mesh, this.cloudDyn.mesh, this.bgDyn.mesh, this.stage]);
      this.opaque();
      return true;
    }

    // the canvas's alpha set to 1 everywhere: see-through (stipple) surfaces leave less in it, and the page
    // would show what is under the canvas through them
    // How far down the picture any sky can show (-1 the bottom, 1 the top): a little below the land's far edge, at the picture's
    // two sides and middle, whatever the camera's tilt. -1, all of it, where that can't be said: the camera on or under the
    // ground, or leaning too far over (a loop)
    skyBottom() {
      const h = this.camPos.y, e = this.cam.matrixWorld.elements, P = this.cam.projectionMatrix.elements;
      if (!(h > 12) || e[5] < 0.5) return -1;
      const lim = -Math.sin(Math.atan(h / (HZ_R * 0.95)) + 0.012); let low = 1;
      for (const x of [-1, -0.5, 0, 0.5, 1]) {
        const vx = (x + P[8]) / P[0], up = y => { const vy = (y + P[9]) / P[5]; return (e[1] * vx + e[5] * vy - e[9]) / Math.hypot(vx, vy, 1); };
        let a = -1, b = 1; if (up(-1) >= lim) return -1; if (up(1) <= lim) continue;
        for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (up(m) < lim) a = m; else b = m; }
        low = Math.min(low, a);
      }
      return low;
    }

    // 3D for glasses (issue 18): the race drawn twice, from two eyes a little apart (the camera moved along its own
    // side-to-side axis, each eye's picture slid so that what is STEREO_AT away lies in the screen's plane: nearer comes
    // out of it, farther goes in). mode 1: red and cyan glasses, the left eye in red and the right in green and blue, one
    // over the other; mode 2: side by side, each eye squeezed into its half, as 3D televisions and headsets take it.
    // The shadow maps are drawn once; the screen's ambient occlusion is left out (it works on the whole picture)
    stereo(mode, draw) {
      const r = this.r, cam = this.cam, gl = r.getContext(), P = cam.projectionMatrix.elements, sz = r.getSize(new T.Vector2());
      const mw = cam.matrixWorld.clone(), mi = cam.matrixWorldInverse.clone(), p8 = P[8], pinv = cam.projectionMatrixInverse.clone(), sm = r.shadowMap.autoUpdate, M = new T.Matrix4();
      const vp = r.getViewport(new T.Vector4()), half = Math.floor(sz.x / 2), rw = REFL.res.value.x; if (mode === 2) REFL.res.value.x = Math.floor(half * r.getPixelRatio());   // (the water's mirror picture, whole in each eye's half: hires-material.js counts from the half's own side)
      try {
        for (const e of [-1, 1]) {
          cam.matrixWorld.copy(mw).multiply(M.makeTranslation(e * STEREO_EYE, 0, 0)); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
          P[8] = p8 - e * P[0] * STEREO_EYE / STEREO_AT; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
          if (mode === 2) { const x = e < 0 ? 0 : half; r.setViewport(x, 0, half, sz.y); r.setScissor(x, 0, half, sz.y); r.setScissorTest(true); }
          // (three.js sets the colour mask afresh for every material: locked while an eye is drawn)
          else { if (e > 0) r.clearDepth(); gl.colorMask(e < 0, e > 0, e > 0, true); r.state.buffers.color.setLocked(true); }
          draw();
          r.shadowMap.autoUpdate = false;
          if (mode !== 2) r.state.buffers.color.setLocked(false);
        }
      } finally {
        r.state.buffers.color.setLocked(false); gl.colorMask(true, true, true, true); r.state.buffers.color.setMask(true);
        r.setScissorTest(false); r.setViewport(vp); r.shadowMap.autoUpdate = sm; REFL.res.value.x = rw;
        cam.matrixWorld.copy(mw); cam.matrixWorldInverse.copy(mi); P[8] = p8; cam.projectionMatrixInverse.copy(pinv);
      }
    }

    opaque() {
      const gl = this.r.getContext(), cc = this.r.getClearColor(new T.Color()), ca = this.r.getClearAlpha();
      gl.colorMask(false, false, false, true);
      this.r.setClearColor(0x000000, 1); this.r.clear(true, false, false);
      gl.colorMask(true, true, true, true);
      this.r.setClearColor(cc, ca);
    }

    resize(w, h, dpr, wide = 1) { this.r.setPixelRatio(dpr); this.r.setSize(w, h, false); this.wide = wide; REFL.on.value = 0; }   // wide: the canvas's width over the 4:3 frame's (and the water's mirror made anew in the next picture: the old one is of another size)

    rw(off) { const a = (this.D << 4) + (off & 0xFFFF); return this.mem[a] | (this.mem[a + 1] << 8); }
    s16(v) { return (v << 16) >> 16; }
    far(off) { return ((this.rw(off + 2) << 4) + this.rw(off)) & 0xFFFFF; }

    // material -> colour and fill pattern, through the lists the renderer uses (material_*_ptr_cpy):
    // pattern type 0 solid, 1 a 4x4 stipple mask (mask 0: not drawn, e.g. the windmill's sail disc)
    color(material) {
      const S = this.S, p = this.pal, w = a => this.rw(this.rw(a) + material * 2);
      const mc = w(S.material_clrlist_ptr_cpy) & 0xFF, type = w(S.material_patlist_ptr_cpy);
      const c = [p[mc * 3] / 63, p[mc * 3 + 1] / 63, p[mc * 3 + 2] / 63];
      c.pat = type === 1 ? w(S.material_patlist2_ptr_cpy) : 0xFFFF;
      if (type === 2) {   // two colours: the second one where the mask is clear; shown as their mix
        const m2 = w(S.material_clrlist2_ptr_cpy) & 0xFF;
        c.two = [c.slice(0, 3), [0, 1, 2].map(k => p[m2 * 3 + k] / 63)];
        for (let k = 0; k < 3; k++) c[k] = (c[k] + p[m2 * 3 + k] / 63) / 2;
      }
      return c;
    }

    // SHAPE3D in dseg -> per primitive a triangle list in shape coordinates, with its paint colour
    // the shapes of the track's scenery (trkObjectList 0x97..0xB5: buildings, trees, the windmill, the boat), not its pieces
    isTerrain(ptr) {   // (the terrain's shapes: sceneshapes2, the hills and slopes, water, the land round them)
      if (!this._terrain) { this._terrain = new Set(); for (let t = 1; t < 19; t++) for (const k of [4, 6]) this._terrain.add(this.rw(this.S.sceneshapes2 + t * 14 + k)); }
      return this._terrain.has(ptr);
    }
    isHillRoad(ptr) {   // (trkObjectList 0xB6..0xC5: the pieces a road on a slope becomes, seg004 subst_hillroad_track)
      if (!this._hillRoad) { this._hillRoad = new Set(); for (let e = 0xB6; e <= 0xC5; e++) for (const k of [4, 6]) this._hillRoad.add(this.rw(this.S.trkObjectList + e * 14 + k)); }
      return this._hillRoad.has(ptr);
    }
    isScenery(ptr) {
      if (!this._scenery) { this._scenery = new Set(); for (let e = 0x97; e <= 0xB5; e++) for (const k of [4, 6]) this._scenery.add(this.rw(this.S.trkObjectList + e * 14 + k)); }
      return this._scenery.has(ptr);
    }
    isFence(ptr) {   // (the fence round the map: trkObjectList by fence_TrkObjCodes, near and far shapes)
      if (!this._fence) { this._fence = new Set(); for (let i = 0; i < 8; i++) for (const k of [4, 6]) this._fence.add(this.rw(this.S.trkObjectList + this.mem[(this.D << 4) + this.S.fence_TrkObjCodes + i] * 14 + k)); }
      return this._fence.has(ptr);
    }
    // where a car's tyres touch the ground, as drawn: its lowest point (the model's own box ends at the body, or at the points the wheels are
    // made from, up to 118 over it: the turntable's shadow lay as high, and cut through the wheels)
    footOf(sh) {
      if (sh.foot === undefined) { let y = 1e9; for (const p of sh.prims) if (p.pat !== 0) for (let k = 1; k < p.tri.length; k += 3) y = Math.min(y, p.tri[k]); sh.foot = y < 1e8 ? y : sh.bb[1]; }
      return sh.foot;
    }
    shape(ptr, paint) {
      // (the same shapes are asked for some 200 times a frame, each time hashing their vertices for the key: within one
      // frame, the first answer stands)
      const mk = ptr * 256 + paint, memo = this.shapeMemo && this.shapeMemo.get(mk);
      if (memo) return memo;
      // (the game leaves a race and throws its models away while the last moments of it are still drawn, a picture or two: a track shape whose
      // list of faces is no longer what it was is drawn as it was last read)
      const sum = this.raceView && this.shapeName(ptr) ? this.facesSum(ptr) : null, good = sum != null && this.shapesGood.get(mk);
      // (the car select: the next car is read into the last one's place, and for that time what lies there is no car: the last whole one stands
      // till the game draws the new one (hires-capture.js). It flashed over the whole screen, or in pieces)
      const kept = !this.raceView && !(ptr >= this.S.game3dshapes && ptr < this.S.game3dshapes + 0x74 * 22) && (this.carsGood || (this.carsGood = new Map())), last = kept && kept.get(mk);
      if (last && Atomics.load(this.I, 14)) return last;
      let r_ = good && good.sum !== sum ? good.sh : this.shapeOnce(ptr, paint);
      if (kept) { if (last && Atomics.load(this.I, 14)) r_ = last; else kept.set(mk, r_); }
      if (sum != null && !good && r_) this.shapesGood.set(mk, { sum, sh: r_ });
      if (this.shapeMemo && r_) this.shapeMemo.set(mk, r_);
      return r_;
    }
    // (the faces' own bytes: the game moves points about, as the start banner's, never these)
    facesSum(ptr) {
      const m = this.mem, np = this.rw(ptr + 6) & 0xFF, k = 2 + (this.rw(ptr + 8) & 0xFF); let h = np * 256 + k, q = this.far(ptr + 10);
      for (let i = 0; i < np; i++) for (let e = q + k + (VCOUNT[m[q]] || 0); q < e; q++) h = h * 31 + m[q] | 0;
      return h;
    }
    // A car's 24 wheel points (its shape's points 8 to 31, six a wheel) as they stand at rest, straight ahead. In a race the game
    // moves them in the shape itself, for the springs and the steering (sub_204AE), in whole units and for its newest frame, not
    // the one shown; the view turns and lifts the wheels itself (steerOf, onRoad). The game keeps them (carshapevecs: the front
    // ones' x and z from their wheel's middle, carshapevec). null: not the ones this shape has, or the game has them otherwise.
    // (a spring goes up to 6 units either way: pressed in as well, as round a pipe at speed. That was taken for another shape, and the
    // whole car sank into the road by the old constant, sinkCars, till it was let out again)
    restVerts(ci, va) {
      const S = this.S, a = ci === 2 ? S.carshapevecs : S.oppcarshapevecs, c = ci === 2 ? S.carshapevec : S.oppcarshapevec, m = this.mem, w = o => this.s16(this.rw(o)), out = [];
      if (a == null || c == null) return null;
      for (let i = 0; i < 24; i++) {
        const v = [0, 2, 4].map(k => this.s16(m[va + 48 + i * 6 + k] | m[va + 49 + i * 6 + k] << 8)), r = [0, 2, 4].map(k => w(a + i * 6 + k)), y = r[1] - v[1];
        if (i < 12) { const o = c + (i < 6 ? 0 : 6); r[0] = w(o) - r[0]; r[2] = w(o + 4) - r[2]; }
        if (Math.abs(y) > 6 || Math.abs(r[0] - v[0]) > 16 || Math.abs(r[2] - v[2]) > 16) return null;
        out.push(...r);
      }
      return out;
    }
    // a track shape's four-letter name in the game's shape files (shape3d_load_all: the names stand in the order of game3dshapes);
    // null for any other shape (cars, menus) or a version whose names aren't where they were
    shapeName(ptr) {
      const S = this.S, i = (ptr - S.game3dshapes) / 22, N = this._names || (this._names = []); if (S.aBarn == null || !(i >= 0 && i < 0x74) || i % 1) return null;
      if (N[i] !== undefined) return N[i];
      const a = (this.D << 4) + S.aBarn + i * 5, n = String.fromCharCode(...this.mem.subarray(a, a + 4));
      return N[i] = /^[\w-]{4}$/.test(n) && !this.mem[a + 4] ? n : null;
    }
    // (plain: as the game has it, no added detail)
    shapeOnce(ptr, paint, plain) {
      const nv = this.rw(ptr), np = this.rw(ptr + 6) & 0xFF, npaint = this.rw(ptr + 8) & 0xFF;
      const va = this.far(ptr + 2), pa = this.far(ptr + 10), m = this.mem;
      if (paint >= npaint) paint = 0;
      const ci = [2, 3].find(i => ptr === this.rw(this.S.trkObjectList + i * 14 + 4)), rest = ci && nv >= 32 ? this.restVerts(ci, va) : null;
      // vertices can be animated in place (the start banner), so their contents are part of the key
      let h = rest ? 1 : 0; if (!rest) for (let i = va, e = va + nv * 6; i < e; i++) h = Math.imul(h, 31) + m[i] | 0;   // (a track's every shape, each game picture)
      else for (let i = va, e = va + nv * 6; i < e; i++) h = (h * 31 + (i >= va + 48 && i < va + 192 ? rest[i - va - 48 >> 1] : m[i])) | 0;
      const det = FX.detail && !plain && root.StuntsDetail ? root.StuntsDetail.of(this.shapeName(ptr)) : null;   // (parts of ours added to the game's model: hires-detail.js)
      const rim = FX.detail && !plain && root.StuntsEdge ? root.StuntsEdge.of(this.shapeName(ptr)) : null;   // (the painted line along a road's edges: hires-edge.js)
      const key = va + ':' + pa + ':' + nv + ':' + np + ':' + paint + ':' + h + (det ? ':detail' : '') + (rim ? ':edge' : '') + (LIT ? ':lit' : '');
      let sh = this.cache.get(key);
      if (sh) return sh;
      const V = [];
      for (let i = 0; i < nv; i++) { const o = va + i * 6; V.push([0, 1, 2].map(k => rest && i >= 8 && i < 32 ? rest[(i - 8) * 3 + k] : this.s16(m[o + k * 2] | (m[o + k * 2 + 1] << 8)))); }
      // track pieces (shapes without wheels): points a few units either side of a tile's edge (505..519; 1017..1031 for the
      // two-tile turns) are on the edge, so
      // neighbouring pieces meet with no crack along hill crests and road joins
      // (a piece two tiles wide has no edge at 512: there is the middle of its road, and a dash's two sides drawn onto it made it a triangle)
      let wheels = false;
      // (a car's windows reach up to its roof line, the top 38% of its height: a dark panel lower down, a grille or rear
      // panel (the DAF Siluro's), is not grown or snapped as glass)
      let vlo = 1e9, vhi = -1e9; for (const v of V) { vlo = Math.min(vlo, v[1]); vhi = Math.max(vhi, v[1]); }
      const winY = vlo + (vhi - vlo) * 0.62;
      { for (let i = 0, q = pa; i < np && !wheels; i++) { if (m[q] === 12) wheels = true; q += 2 + npaint + (VCOUNT[m[q]] || 0); }
        if (!wheels) for (const k of [0, 2]) { let wide = 0; for (const v of V) wide = Math.max(wide, Math.abs(v[k])); for (const v of V) { const a = Math.abs(v[k]); if (a > 504 && a < 520 && a !== 512 && wide < 520) v[k] = Math.sign(v[k]) * 512; else if (a > 1016 && a < 1032 && a !== 1024) v[k] = Math.sign(v[k]) * 1024; } } }
      const prims = [], fen = !wheels && this.isFence(ptr);
      let ext = 0; for (const v of V) ext = Math.max(ext, Math.abs(v[0]), Math.abs(v[1]), Math.abs(v[2]));
      // the vertices polygon faces use: one lying along another face's edge (a T-junction) is added to that face, so
      // neighbours share the same points and no hairline crack opens between them (see weld())
      const faceVerts = [];
      { const used = new Set();
        for (let i = 0, q = pa; i < np; i++) { const type = m[q], n = VCOUNT[type] || 0; if ((type >= 3 && type <= 10) || type === 13) for (let k = 0; k < n; k++) used.add(m[q + 2 + npaint + k]); q += 2 + npaint + n; }
        for (const i of used) if (V[i]) faceVerts.push(V[i]); }
      let o = pa, baseIdx = -1;
      const c1a = this.far(ptr + 14), c2a = this.far(ptr + 18), rd = a => (m[a] | m[a + 1] << 8 | m[a + 2] << 16 | m[a + 3] << 24) >>> 0;   // per primitive: the view directions it is drawn from, and those it is drawn double-sided from
      for (let i = 0; i < np; i++) {
        const type = m[o], pflags = m[o + 1]; o += 2;
        const mat = m[o + Math.min(paint, npaint - 1)]; o += npaint;
        const n = VCOUNT[type] || 0, idx = Array.from(m.subarray(o, o + n)); o += n;
        let wheel = null, wheelR = 0, wheelPart = null;
        const tri = [], lofs = [], c0 = this.color(mat);
        // (a car's two-colour paint, dots of one on the other: mostly the darker one, as it reads on the original's
        // small screen; an even mix comes out pale, as if see-through)
        let c = c0;
        if (wheels && c0.two) { const [a, b] = c0.two, la = a[0] + a[1] + a[2], lb = b[0] + b[1] + b[2], [d, l] = la < lb ? [a, b] : [b, a]; c = [0, 1, 2].map(k => d[k] * 0.75 + l[k] * 0.25); c.pat = c0.pat; }
        const P = idx.map(i => V[i]);
        if (!P.some(p => !p)) {
          if ((type >= 3 && type <= 10) || type === 13) { const Pw = weld(P, faceVerts); for (let k = 1; k < Pw.length - 1; k++) tri.push(Pw[0], Pw[k], Pw[k + 1]); }
          else if (type === 2 && !(!wheels && !fen && [0, 2].some(k => P.every(p => { const a = Math.abs(p[k]), e = Math.round(a / 512) * 512; return e >= 512 && Math.abs(a - e) <= 6; })))) line(tri, P[0], P[1], lofs, Math.min(2.5, Math.max(LINE_W, ext * 0.008)));
          // (a track piece's line along the very edge of its tile, as a wall's end: the piece beside it ends there too, the wall
          // runs on unbroken, and the line, widened to its least width on screen, stood as a dark seam down every joint, issue 37.
          // Not the map's edge fence: those lines are its posts)
          else if (type === 11) sphere(tri, P[0], dist(P[0], P[1]) / 2);   // (the distance is the sphere's width: the original draws it about half that each way, preRender_sphere)
          else if (type === 12) { wheel = []; wheelPart = []; wheelPart.front = idx.every(j => j >= 8 && j < 20); wheelR = dist(P[0], P[1]); cylinder(tri, P[0], P[3], wheelR, wheel, P[1], P[2], wheelPart); }   // (vertices 8..19: the front wheels the game steers, sub_204AE)
          else if (type === 1) line(tri, P[0], P[0], lofs, Math.min(2.5, Math.max(LINE_W, ext * 0.008)));
        }
        const poly = (type >= 3 && type <= 10) || type === 13;
        // decals: primitive flag 2 marks a primitive belonging to the nearest earlier one without it (its base);
        // the original paints it straight after the base whatever the depth, and skips it when the base is
        // hidden. Here it is laid flat onto the base's plane and drawn with a small depth bias.
        let rank = type === 2 || type === 1 ? 1 : 0, plane = null;
        if (pflags & 2 && baseIdx >= 0) {
          // flattened onto a plane it (nearly) lies on: its base, the nearest earlier unflagged primitive, if
          // close enough (on large sloped pieces the markings sit up to ~12 units off, from rounding), else the
          // earlier polygon it lies closest to (the Countach's windscreen pillars follow a small side
          // triangle), else left where it is
          const tol = Math.max(3, 0.03 * ext), far = q => Math.max(...P.map(v => Math.abs(dot(q.plane.n, v) - q.plane.d)));
          let b = prims[baseIdx], on = null;
          if (P.length && !P.some(p => !p)) {
            if (b.plane && far(b) <= tol) on = b;
            else { let best = tol; for (const q of prims) if (!q.decal && q.plane) { const e = far(q); if (e <= best) { best = e; on = q; } } }
          }
          if (on) b = on;
          rank = b.rank + 1;
          if (on) for (let k = 0; k < tri.length; k++) { const v = tri[k], e = dot(on.plane.n, v) - on.plane.d; tri[k] = [v[0] - e * on.plane.n[0], v[1] - e * on.plane.n[1], v[2] - e * on.plane.n[2]]; }
          // (a line's widening to its least width on screen kept in the plane too: across it, half the line stood out of the
          // face, past its edge: the Ferrari GTO's roof trim showed as a black sliver over the roof in the car select)
          if (on) for (let k = 0; k < lofs.length; k++) { const v = lofs[k], e = dot(on.plane.n, v); lofs[k] = [v[0] - e * on.plane.n[0], v[1] - e * on.plane.n[1], v[2] - e * on.plane.n[2]]; }
          // (a car's window: a dark neutral face laid on a body panel, a good share of it. The original drew it a little inside
          // the panel, a body-coloured rim one or two of its pixels wide; in HD that rim was a thick band, the glass looking
          // too small: grown out towards the panel's edges, most of the way, a slim frame left)
          let glass = false;
          if (on && wheels && poly && tri.length >= 3 && on.tri && on.tri.length >= 9) {
            const sat = Math.max(...c) - Math.min(...c), bv = [];
            for (let k = 0; k + 2 < on.tri.length; k += 3) bv.push([on.tri[k], on.tri[k + 1], on.tri[k + 2]]);
            if (sat < 0.03 && Math.max(...c) < 0.42 && triArea(tri) > 0.15 * triArea(bv) && Math.max(...tri.map(v => v[1])) > winY) { glass = true; growInside(tri, bv, GLASS_GROW); snapCorners(tri, bv); }
            // (a panel whose corners are not in one plane is drawn bent, and stands in places above the plane its decals lie flat in: the
            // Countach's bonnet hid most of one lamp. Such a decal is moved out by as much as the panel stands over it there, a fraction of a unit)
            if (!glass) { const up = standsOver(tri, bv, on.plane); if (up > 0.05) for (let k = 0; k < tri.length; k++) tri[k] = tri[k].map((x, i) => x + on.plane.n[i] * up); }
          }
        } else baseIdx = prims.length;
        if (poly && P.length >= 3 && !P.some(p => !p)) plane = planeOf(P);
        // (a wheel in the original's three colours: its material for the tread, the next one for the tyre's
        // side, the one after for the hub; see preRender_wheel's caller)
        prims.push({ mat, f3: poly && P.length >= 3 && !P.some(p => !p) ? facePlane(P) : null, cull1: rd(c1a + i * 4), cull2: rd(c2a + i * 4), one: poly && !(pflags & 1) ? 1 : 0, lofs: lofs.length ? new Float32Array(lofs.flat()) : null, wheel: wheel && new Float32Array(wheel), wheelR, wheelAt: wheel && idx.every(j => j >= 8 && j < 32) ? Math.floor((Math.min(...idx) - 8) / 6) : null, wheelPart: wheelPart && new Uint8Array(wheelPart), front: !!(wheelPart && wheelPart.front && wheelPart.centre), wheelCtr: wheelPart && wheelPart.centre, wheelHalf: wheelPart && wheelPart.halfW, phiGame: wheelPart && wheelPart.phi, wheelC: wheel && [c, this.color(mat + 1), this.color(mat + 2)], idx: prims.length, level: !!plane && Math.abs(plane.n[1]) > 0.95, tri: new Float32Array(tri.flat()), c, poly, rank, plane, box: plane && plane.box, pat: c.pat, decal: !!(pflags & 2) });
      }
      // a building's one-sided face whose back shows from outside is drawn from both sides: seen from behind it is not
      // drawn, and the sky showed through (the barn's upper roof from below, past the gable it overhangs; through that
      // gap, inside the far gable)
      if (!wheels && this.isTerrain(ptr)) for (const p of prims) p.slope = 1;
      // (a road up a hill (the hill-road pieces): its grass and road shaded as the hill around it, not its upright barriers)
      else if (!wheels && this.isHillRoad(ptr)) for (const p of prims) if (p.plane && Math.abs(p.plane.n[1]) > 0.8) p.slope = 1;
      if (!wheels && this.isScenery(ptr)) {
        const B = this.backs || (this.backs = new Map()), k = va + ':' + pa + ':' + nv + ':' + np + ':' + h; if (B.size > 500) B.clear();   // (worked out once for a shape, not again for each of its coats of paint, nor with and without the added detail)
        if (!B.has(k)) B.set(k, backShows(prims)); for (const i of B.get(k)) prims[i].one = 0;
      }
      let y0 = 1e9, y1 = -1e9;
      for (const v of V) { y0 = Math.min(y0, v[1]); y1 = Math.max(y1, v[1]); }
      const bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
      for (const v of V) for (let k = 0; k < 3; k++) { bb[k] = Math.min(bb[k], v[k]); bb[k + 3] = Math.max(bb[k + 3], v[k]); }
      // (the opening's road round the maker's logo: its four quarters run 10 past each other where they meet, two greys in one plane, and
      // which showed changed with the view, at the sides of a wide window: each ends on the line between them. Two such logos: the whole ring, and, as the view draws back, the one with the letters, 15 pieces of it)
      const quarter = p => p.tri && p.tri.length === 18 && (p.mat === 19 || p.mat === 20) && p.tri.every((v, k) => k % 3 !== 1 || v === 0);
      // (and a unit up: the plate it lies on is in the same plane, and seen from close over the road, or from afar, the depth's steps let the plate through, for single pictures. No piece of a track's: a chicane is made alike, and its road was lifted over its own lines)
      if (prims.length > 27 && !this.shapeName(ptr) && prims.filter(quarter).length > 11) for (const p of prims) if (quarter(p)) for (let k = 0; k < 18; k += 3) { p.tri[k + 1] = 1; for (const c of [0, 2]) if (Math.abs(p.tri[k + c]) === 10 && Math.abs(p.tri[k + 2 - c]) > 400) p.tri[k + c] = 0; }
      // a face lying flat on an earlier one, inside it, without the decal flag (a traffic light's lamp on its box):
      // the original paints it after, over the other; here it is ranked over it as a decal is, so the two do not
      // fight for depth
      const flatOn = (t, q) => {
        const u = q.tri, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
        for (let k = 0; k < t.length; k += 3) if (Math.abs(q.plane.n[0] * t[k] + q.plane.n[1] * t[k + 1] + q.plane.n[2] * t[k + 2] - q.plane.d) > 1) return false;
        for (let k = 0; k < u.length; k += 3) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], u[k + c]); hi[c] = Math.max(hi[c], u[k + c]); }
        for (let k = 0; k < t.length; k += 3) for (let c = 0; c < 3; c++) if (t[k + c] < lo[c] - 1 || t[k + c] > hi[c] + 1) return false;
        return true;
      };
      for (let i = 1; i < prims.length; i++) {
        const p = prims[i], t = p.tri;
        // (a car's decal on an earlier decal of the same base: over it too. The Lancia's badge on its grille, both of one rank, showed in shreds)
        if (wheels && p.decal && p.plane && t.length >= 9) for (let j = i - 1; j >= 0 && prims[j].decal; j--) { const q = prims[j]; if (q.plane && q.tri.length >= 9 && q.rank >= p.rank && flatOn(t, q)) p.rank = q.rank + 1; }
        if (p.decal || !p.plane || !t || t.length < 9) continue;
        for (let j = i - 1; j >= 0; j--) {
          const q = prims[j], u = q.tri;
          if (!q.plane || !u || u.length < 9 || q.rank > p.rank || Math.abs(dot(q.plane.n, p.plane.n)) < 0.999) continue;
          if (flatOn(t, q)) {
            p.rank = q.rank + 1;
            // (and its own decals over it still: the Ferrari GTO's lamps on its grille, given their rank before the grille had this one, flickered through it in stripes)
            if (wheels) for (let k = i + 1; k < prims.length && prims[k].decal; k++) prims[k].rank = Math.max(prims[k].rank, p.rank + 1);
            // (a window laid this way, no decal flag (the Lancia's rear glass): grown out as one with it is, above)
            if (wheels && p.c) {
              const sat = Math.max(...p.c) - Math.min(...p.c), V = a => { const r = []; for (let k = 0; k + 2 < a.length; k += 3) r.push([a[k], a[k + 1], a[k + 2]]); return r; };
              const pv = V(t), qv = V(u);
              if (sat < 0.03 && Math.max(...p.c) < 0.42 && triArea(pv) > 0.15 * triArea(qv) && Math.max(...pv.map(v => v[1])) > winY) { growInside(pv, qv, GLASS_GROW); snapCorners(pv, qv); p.tri = new Float32Array(pv.flat()); }
            }
            break;
          }
        }
      }
      // a tunnel: see-through faces up over the car, turned down (its roof, a piece of its own over the road): under it
      // all is one shade (see underRoof in the material), the cars' own shadows on top
      {
        const ys = p => { let lo = 1e9, hi = -1e9; for (let k = 1; k < p.tri.length; k += 3) { lo = Math.min(lo, p.tri[k]); hi = Math.max(hi, p.tri[k]); } return [lo, hi]; };
        for (const p of prims) if (p.pat && seeThrough(p.pat) && p.tri.length && p.plane && p.plane.n[1] < -0.2 && ys(p)[0] >= 80) p.roof = true;
      }
      // a loop (or a corkscrew): road bent round, its see-through faces facing up, down and sideways in the one piece. All
      // of them cast, the loop's whole ring of shadow (a fence's stand only upright; a deck's or a tunnel's roof lie flat).
      // And its top, turned down, is no tunnel's roof: under it was all one shade, a box with hard edges inside the loop
      {
        const st = prims.filter(p => p.pat && seeThrough(p.pat) && p.plane && p.tri && p.tri.length);
        if (st.some(p => p.plane.n[1] > 0.85) && st.some(p => p.plane.n[1] < -0.85) && st.some(p => Math.abs(p.plane.n[1]) < 0.5)) for (const p of st) { p.ribbon = true; p.roof = false; }
      }
      // trees: a green canopy held up over a brown trunk. A tree standing alone (nothing in its shape but canopy and
      // trunk) casts its own shadow, canopy and trunk, through the sun's shadow map like everything else, and so does a
      // tree on another piece, as a traffic island's
      {
        const vs = p => { const a = []; for (let k = 0; k < p.tri.length; k += 3) a.push([p.tri[k], p.tri[k + 1], p.tri[k + 2]]); return a; };
        const green = c => c && c[1] > 0.45 && c[1] > c[0] * 1.35 && c[1] > c[2] * 1.35, brown = c => c && c[0] > 0.4 && c[0] > c[1] * 1.3 && c[1] > c[2];
        const cands = prims.filter(p => p.tri.length && green(p.c) && Math.min(...vs(p).map(v => v[1])) >= 40);
        const trunks = prims.filter(p => p.tri.length && brown(p.c));
        const trees = [];
        for (const p of cands) {
          const v = vs(p), cx = v.reduce((a, q) => a + q[0], 0) / v.length, cz = v.reduce((a, q) => a + q[2], 0) / v.length;
          let t = trees.find(t => Math.hypot(t.sx / t.n - cx, t.sz / t.n - cz) < 120);
          if (!t) trees.push(t = { sx: 0, sz: 0, n: 0, ps: [] });
          t.sx += cx; t.sz += cz; t.n++; t.ps.push(p);
        }
        const tree = new Set();
        for (const t of trees) {
          const cx = t.sx / t.n, cz = t.sz / t.n, y0 = Math.min(...t.ps.flatMap(vs).map(v => v[1]));
          for (const p of t.ps) tree.add(p);
          for (const q of trunks) if (vs(q).some(v => Math.hypot(v[0] - cx, v[2] - cz) < 60 && Math.abs(v[1] - y0) < 30)) tree.add(q);
        }
        const alone = trees.length && prims.every(p => !p.tri.length || tree.has(p));
        if (!alone) for (const p of tree) p.onPiece = true;   // (a tree on another piece, a traffic island's: it casts too, canopy and trunk, as one alone)
      }
      if (fen) fence(prims);
      closeDecalGaps(prims);
      // a car's see-through faces (the original's dotted glass: windscreens, side windows) solid, dark glass: drawn
      // half see-through they showed the body's inside and a wheel through them (the model has no inside to show)
      // (windows only, reaching up to the roof line; a dotted grille or rear panel lower down (the DAF Siluro's) stays as
      // it was, or it became shiny glass)
      let ylo = 1e9, yhi = -1e9; if (wheels) for (const p of prims) if (!p.wheel && p.f3) for (let k = 1; k < p.tri.length; k += 3) { ylo = Math.min(ylo, p.tri[k]); yhi = Math.max(yhi, p.tri[k]); }
      const ycut = ylo + (yhi - ylo) * 0.34, topY = p => { let t = -1e9; for (let k = 1; k < p.tri.length; k += 3) t = Math.max(t, p.tri[k]); return t; }, ywin = ylo + (yhi - ylo) * 0.62, midY = p => { let my = 0; for (let k = 1; k < p.tri.length; k += 3) my += p.tri[k]; return my / (p.tri.length / 3); };
      // (glass: the shine (spin 0.25, see the car's shading) only on dark neutral faces reaching up to the roof line, the
      // top 38% of the car's height (windscreens, side and rear windows); below, a dark grey face is a grille, bumper or rear panel)
      if (wheels) for (const p of prims) if (!p.wheel && p.tri.length && topY(p) > ywin) p.glass = 1;
      if (wheels) for (const p of prims) if (seeThrough(p.pat) && p.poly && !p.wheel && p.tri.length) { p.pat = 0xFFFF; if (topY(p) > ywin && p.c && Math.max(...p.c) - Math.min(...p.c) < 0.15) p.c = [0.2, 0.2, 0.2]; }   // (every dotted face solid (seen through, the inside of the car and a wheel showed: the Acura's side intake); only windows, up to the roof line, as dark glass: a lower one (the DAF's grille) keeps its colour)
      // a level one-sided face up off the ground (a tunnel's roof, a deck's underside) is drawn from both sides:
      // the original shows a tunnel's roof only from inside, so from outside it looked roofless
      for (const p of prims) if (p.one && p.level && !p.rank && p.tri.length) { let y = 0; for (let k = 1; k < p.tri.length; k += 3) y += p.tri[k]; if (y / (p.tri.length / 3) > y0 + 100) p.one = 0; }
      // a car's chassis seen from below (its grey faces looking straight down; the normals point inwards): from above not drawn, as in the
      // original: the Porsche 962's sheet over its front wheels stands higher than the bonnet between them, and lay across the nose like a hole with the road in it
      if (wheels) for (const p of prims) if (p.one && p.f3 && p.f3[1][1] > 0.9 && p.c && p.c[0] > 0.12 && p.c[0] < 0.45 && Math.max(...p.c) - Math.min(...p.c) < 0.02) p.under = 1;
      // a car's chassis (its neutral grey faces: under-tray, valances, floor) a little further in: where one lay
      // just behind a body panel the two cut through each other, a thin grey line across the bumper; the original
      // painted the panel over it (3 units in: 1.2 left a dashed line along the bumper's lower edge again)
      if (wheels) {
        let cx = 0, cy = 0, cz = 0, n = 0;
        for (const p of prims) if (!p.wheel && p.f3) for (let k = 0; k < p.tri.length; k += 3) { cx += p.tri[k]; cy += p.tri[k + 1]; cz += p.tri[k + 2]; n++; }
        cx /= n; cy /= n; cz /= n;
        // (only low on the car, its lower third: the same grey up on the body is glass (windscreens, rear windows), and
        // pushed in it left slits round each pane, the inside of the car seen through them)
        for (const p of prims) {
          const c = p.c; if (p.wheel || !p.f3 || !c || Math.abs(c[0] - c[1]) > 0.02 || Math.abs(c[1] - c[2]) > 0.02 || c[0] < 0.12 || c[0] > 0.45) continue;
          if (midY(p) > ycut) continue;
          for (let k = 0; k < p.tri.length; k += 3) {
            const dx = cx - p.tri[k], dy = cy - p.tri[k + 1], dz = cz - p.tri[k + 2], l = Math.hypot(dx, dy, dz) || 1;
            p.tri[k] += dx / l * 3; p.tri[k + 1] += dy / l * 3; p.tri[k + 2] += dz / l * 3;
          }
        }
      }
      if (det) root.StuntsDetail.run(det, { prims, bb, paint, color: m => this.color(m), pal: this.pal });   // (last: the game's own faces stay as worked out without it)
      if (rim && !wheels) root.StuntsEdge.run(rim, { prims, bb });
      if (LIT) leaning(this.shapeName(ptr), prims);
      if (!LIT && !wheels) for (const p of prims) if (!p.slope && p.tri.length) p.lamp = root.StuntsLight.win(p);   // (a building's windows known in any light: an hour may be chosen on the track screen, and the track cannot be made again there)
      if (LIT) for (const p of prims) if (!p.wheel && !p.slope && p.tri.length) p.lamp = wheels ? LIT.carLamp(p.mat) : LIT.win(p);   // (a car's lamps, a building's windows, the detail's too, lit after sunset)
      sh = { prims, key, flat: y1 - y0 < 4, bb, atRest: rest, fence: fen };   // flat shapes (roads, flat land) lie on the ground: no shadow
      if (this.cache.size > 3000) this.cache.clear();
      this.cache.set(key, sh);
      return sh;
    }

    snapshot(now) {
      const I = this.I, b = I[0], base = 16 + b * H.BUF, n = I[base];
      const Iw = new Int32Array(I.buffer, 4 * (16 + 2 * H.BUF), 18);
      const f = { t: now, p: [I[base + 1], I[base + 2], I[base + 3], I[base + 4]], objs: [] };
      const q = Iw.subarray(b * 9, b * 9 + 9), k = 1 / 16384;
      // MATRIX is stored column-major (_11, _21, _31, _12, ...): row i of the matrix is q[i], q[i+3], q[i+6]
      f.R = new T.Matrix4().set(q[0] * k, q[3] * k, q[6] * k, 0, q[1] * k, q[4] * k, q[7] * k, 0, q[2] * k, q[5] * k, q[8] * k, 0, 0, 0, 0, 1);
      for (let i = 0; i < n; i++) {
        const o = base + H.HDR + i * H.ENT;
        const m = I.subarray(o + 2, o + 11), t = I.subarray(o + 11, o + 14), s = (I[o + 15] < 0 ? -I[o + 15] : I[o + 15] ? 0.5 : 1) / 16384;   // (below nought: Stunts 1.0's own size, hires-capture.js)
        f.objs.push({ ptr: I[o], paint: I[o + 1], flags: I[o + 14], varA: I[o + 17], mask: I.slice(o + 18, o + 26), wp: [I[o + 26], I[o + 27], I[o + 28]], C: [m[0] * s, m[3] * s, m[6] * s, t[0], m[1] * s, m[4] * s, m[7] * s, t[1], m[2] * s, m[5] * s, m[8] * s, t[2]], pos: new T.Vector3(t[0], t[1], t[2]) });
      }
      f.cam = I[base + 13] ? [I[base + 10], I[base + 11], I[base + 12]] : null;
      { const o = 16 + 2 * H.BUF + 18 + b * H.SKY; f.stars = !f.cam && I[o] >= 0 ? I.slice(o + 1, o + 1 + I[o] * 4) : null; }   // (the intro's, else null)
      f.preview = !!I[base + 14];   // the track menu's overview (no objects: the page orbits the whole track)
      f.who = I[base + 15] & 256 ? 3 : 2;   // (the car it follows: the player's, or with F the opponent's)
      f.mode = I[base + 15] !== 255 ? I[base + 15] & 255 : null;   // the camera it was drawn with (the view plays a little behind the game: after C, the game is already on the next one)
      const ob = base + H.HDR + H.MAX * H.ENT, cnt = I[ob];
      f.order = I.slice(ob + 1, ob + 1 + cnt);
      f.pts = I.slice(ob + 1 + H.ORD, ob + 1 + H.ORD + cnt * H.PTS);
      return f;
    }

    crosses(C, t) {
      for (let i = 0; i < t.length; i += 3) if (C[8] * t[i] + C[9] * t[i + 1] + C[10] * t[i + 2] + C[11] < 12) return true;
      return false;
    }

    // returns false when no 3D frame is current (menus)
    // Where a frame's time goes, for the performance box (?perf, the key left of 1): the graphics chip's own clock on each
    // part of the picture (EXT_disjoint_timer_query_webgl2, where the browser has it: Chrome on most computers and some
    // phones; not Safari), and the processor's time on the 3D view. Only while the box shows (prof.on): the timing costs
    // a little itself. Each part's time is taken in turn, never one inside another (the clock allows one at a time): a
    // shadow map drawn within the main picture ends the picture's time and starts its own, and the picture's resumes after
    profInit() {
      if (this.prof) return this.prof;
      const r = this.r, gl = r.getContext(), ext = r.capabilities.isWebGL2 ? gl.getExtension('EXT_disjoint_timer_query_webgl2') : null;
      const P = this.prof = { on: false, gpu: !!ext, fid: 0, last: 0, sum: {}, cpu: 0, n: 0, stats: null, cur: null, q: null, pend: [], pool: [], page: {}, mark: 0, split: false, turn: 0, lags: [] };   // (turn: the pictures drawn, lags: how many of them later each timed one's answer came)
      const end = () => { if (!P.q) return; gl.endQuery(ext.TIME_ELAPSED_EXT); P.pend.push([P.q, P.qOf, P.fid, performance.now(), P.turn]); P.q = null; };
      // (the page's own time goes by the same names, for the log (perflog.js): what is done between the parts is "getting ready")
      const page = () => { const t = performance.now(), k = P.cur || 'getting ready'; P.page[k] = (P.page[k] || 0) + t - P.mark; P.mark = t; };
      const begin = cat => { if (root.perfLog) page(); P.cur = cat; if (!ext) return; end(); if (!cat) return; P.qOf = cat; P.q = P.pool.pop() || gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, P.q); };
      // A part's name: what it belongs to, a comma, which one of those (the box adds up all before the comma, the log keeps each). A part
      // made elsewhere names itself: userData.part on its scene, or on a mesh within the race's (told apart in a split picture, below),
      // or part on the picture it draws into
      const catOf = (sc, cam) => {
        const t = r.getRenderTarget(), own = t && t.part || sc.userData.part;
        if (own) return own;
        if (t && t === this.reflRT) return 'mirror, water';
        if (t && t === this.roadRT) return 'mirror, road';
        if (t && LIT && t === LIT.headRT) return 'shadows, headlights';
        if (t && t.isWebGLCubeRenderTarget) return 'reflections';
        if (t && (t === this.giRT || t === this.giDM)) return 'light';
        if (t && t === this.ogRT) return 'ghost';
        if (cam === this.carShCam) return null;   // (nothing but the cars' shadow maps, each under its own name)
        if (sc === this.scene) return 'scene';
        return t ? 'other' : 'sky';
      };
      // The race's scene and the sky are one long drawing each. In one picture of 33, while the log is kept, they are timed piece by piece as well
      // (that picture itself costs a little more, so not in each; 33: no multiple of the turns the shadow maps take)
      const names = () => {
        const nm = (n, ...os) => { for (const o of os.flat()) if (o && !o.userData.part) o.userData.part = n; }, W = root.StuntsWeather, m = d => d && d.mesh;
        nm('scene, clouds', this.clouds3 && this.clouds3.meshes, m(this.cloudDyn)); if (W) { nm('scene, cloud deck', W.deck && W.deck.meshes); nm('scene, rain or snow', W.fall); nm('scene, lightning', W.bolt); }
        nm('scene, fire, smoke and dust', m(this.boomFx)); nm('scene, cars', m(this.dynCar), m(this.footBuf)); nm('scene, ghost', m(this.ghostBuf), this.ghostDepth); nm('scene, grass', (this.grass || []).map(m));
        if (LIT) nm('sky, stars', LIT.starM); nm('sky, mountains', this.domeScene.children.filter(o => o !== this.dome && !(LIT && o === LIT.starM)));
      };
      const rr = r.render.bind(r);
      r.render = (sc, cam) => {
        if (!P.on) return rr(sc, cam);
        const was = P.cur, cat = catOf(sc, cam);
        if (!P.split || cat !== 'scene' && cat !== 'sky') { begin(cat); rr(sc, cam); begin(was); return; }
        const d = r.renderBufferDirect, rest = cat === 'scene' ? 'scene, land and track' : 'sky, itself'; names(); begin(null);
        r.renderBufferDirect = (c, s, g, m, o, gr) => { if (!P.maps && s === sc) { const k = o.userData.part || rest; if (k !== P.cur) begin(k); } d.call(r, c, s, g, m, o, gr); };
        try { rr(sc, cam); } finally { r.renderBufferDirect = d; begin(was); }
      };
      // (each shadow map by itself, from shadowSkip, which knows the ones really drawn)
      const lightOf = L => L === this.sun ? this.farAt ? 'shadows, whole track' : 'shadows, far' : L === this.nearSun ? 'shadows, near' : 'shadows, car ' + ((this.carSuns || []).indexOf(L) + 1);
      P.lights = (go, draw, sc, cam) => { const was = P.cur, sm = r.shadowMap, nu = sm.needsUpdate; P.maps = true; for (const L of go) { begin(lightOf(L)); sm.needsUpdate = nu; draw([L], sc, cam); } P.maps = false; begin(was); };
      if (/[?&]shevery\b/.test(Q)) { const sm = r.shadowMap.render.bind(r.shadowMap); r.shadowMap.render = (...a) => { if (!P.on) return sm(...a); const was = P.cur; begin('shadows'); P.maps = true; sm(...a); P.maps = false; begin(was); }; }
      // (the answers that have come: looked for at the end of every picture, timed or not, so that how long they took is known)
      P.read = t1 => {
        let lost = null;
        while (P.pend.length && gl.getQueryParameter(P.pend[0][0], gl.QUERY_RESULT_AVAILABLE)) {
          if (lost === null) lost = gl.getParameter(ext.GPU_DISJOINT_EXT);
          const [q, cat, fid, at, turn] = P.pend.shift();
          const ms = lost ? null : gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6, k = cat.split(',')[0]; if (!lost) P.sum[k] = (P.sum[k] || 0) + ms;
          if (!lost && !(P.pend.length && P.pend[0][2] === fid)) P.lags.push(P.turn - turn);   // (the picture's last part: the whole of it is done)
          if (root.perfLog) root.perfLog.gpuTime(fid, cat, ms, t1 - at);   // (null: the chip was called away, that picture's times are no good)
          P.pool.push(q);
        }
        if (P.pend.length > 400) { P.pool.push(...P.pend.map(p => p[0])); P.pend.length = 0; }   // (results that never come: dropped)
      };
      P.frame = (t0, t1) => {
        if (!P.on) return;
        P.cpu += t1 - t0; P.n++; P.last = t1 - t0;
        if (root.perfLog) { page(); root.perfLog.page(P.page); P.page = {}; }
        if (ext) P.read(t1);
        if (t1 - (P.at || 0) > 1000 && P.n) {
          const n = P.n, gpu = ext ? Object.entries(P.sum).map(([k, v]) => [k, v / n]).sort((x, y) => y[1] - x[1]) : null;
          P.stats = { cpu: P.cpu / n, gpu, gpuAll: gpu ? gpu.reduce((s, x) => s + x[1], 0) : null, px: r.getDrawingBufferSize(new T.Vector2()) };
          // (for main.js sharpen: since when these count, the share of the answers there by the next picture, and the middle one's delay in pictures; fewer than three say nothing of it)
          const l = P.lags.sort((a, b) => a - b); P.stats.from = P.at || 0; P.stats.soon = l.length ? l.filter(x => x < 2).length / l.length : 0; P.stats.lag = l.length > 2 ? l[l.length >> 1] : 0;
          P.sum = {}; P.lags = []; P.cpu = 0; P.n = 0; P.at = t1;
        }
      };
      return P;
    }

    render(now, keep) {
      // (one picture in 21 timed (odd: in turn each of the pictures the shadow maps and the mirrors take turns over), box or no box, where the graphics chip has a clock: how much room it has left, for a sharper picture
      // where the screen has more pixels than the view (main.js sharpen))
      const P = this.prof, some = this.timeSome && !(P && P.on) && (this.profN = (this.profN | 0) + 1) % 21 === 0; if (some) { this.profInit().on = true; try { return this.render(now, keep); } finally { this.prof.on = false; } }
      if (P) P.turn++;
      if (P && P.on) { P.fid++; const t0 = P.mark = performance.now(); P.cur = null; P.split = !!root.perfLog && !root.perfLog.still && P.fid % 33 === 0; const ok = this.modern ? this.renderModern(now, keep) : this.renderClassic(now, keep); P.frame(t0, performance.now()); return ok; }
      const ok = this.modern ? this.renderModern(now, keep) : this.renderClassic(now, keep); if (P && P.pend.length) P.read(performance.now());
      return ok;
    }

    renderClassic(now, keep) {
      const I = this.I, seq = I[1];
      if (seq !== this.seq) {
        this.seq = seq; this.lastFrame = now;
        this.prev = this.cur; this.cur = this.snapshot(now);
        if (this.prev) this.period = Math.min(150, Math.max(16, now - this.prev.t));
      }
      if (!this.cur || (now - this.lastFrame > 400 && !keep)) return false;
      const cur = this.cur, prev = this.prev;
      const a = prev ? Math.min(1, (now - cur.t) / (this.period || 50)) : 1;
      const [p5, p8, p9, p10] = cur.p;
      const near = 8, far = 60000;
      // original projection: px = p5 + x*p9/z, py = p8 - y*p10/z on 320x200; view space is z-mirrored
      this.cam.projectionMatrix.set(
        p9 / 160, 0, -(p5 / 160 - 1), 0,
        0, p10 / 100, -(1 - p8 / 100), 0,
        0, 0, (far + near) / (near - far), 2 * far * near / (near - far),
        0, 0, -1, 0);
      this.cam.projectionMatrixInverse.copy(this.cam.projectionMatrix).invert();

      // per shape: camera-space transform, eased from the matching shape of the previous game frame
      // (the same shape whose position, turned by the camera's rotation since, lands nearest)
      let byPtr = null, D = null;
      if (prev && a < 1) {
        byPtr = new Map();
        for (const o of prev.objs) { if (!byPtr.has(o.ptr)) byPtr.set(o.ptr, []); byPtr.get(o.ptr).push(o); }
        D = cur.R.clone().multiply(prev.R.clone().transpose());
      }
      const tmp = new T.Vector3(), Cs = cur.objs.map(o => {
        const list = byPtr && byPtr.get(o.ptr);
        if (!list) return o.C;
        let best = null, bd = Math.pow(150 + o.pos.length() * 0.03, 2);
        for (const po of list) { const d = tmp.copy(po.pos).applyMatrix4(D).distanceToSquared(o.pos); if (d < bd) { bd = d; best = po; } }
        return best ? o.C.map((v, i) => best.C[i] + (v - best.C[i]) * a) : o.C;
      });

      // paint in the original's order
      const P = this.pos, Cc = this.col;
      let nv = 0;
      for (let k = 0; k < cur.order.length; k++) {
        const e = cur.order[k], oi = e >> 8, pi = e & 255, o = cur.objs[oi];
        if (!o) continue;
        const pr = this.shape(o.ptr, o.paint).prims[pi];
        if (!pr || !pr.tri.length || pr.pat === 0) continue;
        const C = Cs[oi], t = pr.tri, c = pr.c;
        if (nv + t.length / 3 > MAXV) break;

        for (let i = 0; i < t.length; i += 3) {
          const x = t[i], y = t[i + 1], z = t[i + 2], j = nv * 3;
          P[j] = C[0] * x + C[1] * y + C[2] * z + C[3];
          P[j + 1] = C[4] * x + C[5] * y + C[6] * z + C[7];
          P[j + 2] = -(C[8] * x + C[9] * y + C[10] * z + C[11]);
          Cc[j] = c[0]; Cc[j + 1] = c[1]; Cc[j + 2] = c[2];
          nv++;
        }
      }
      this.geo.setDrawRange(0, nv);
      this.geo.attributes.position.needsUpdate = true;
      this.geo.attributes.color.needsUpdate = true;
      this.r.render(this.scene, this.cam);
      return true;
    }
  }

  // (the nearest the camera draws: small, so the in-car view never cuts away a wall or road right beside it; the
  // logarithmic depth buffer keeps its precision however near)
  // (NEAR: nothing nearer is drawn; the game's own limit is 12. A depth picture's steps grow with the square of the distance, over
  // this: at 1 they were 6 units at 10,000, more than a window lies in front of its wall, and distant windows, signs and road lines
  // came and went through what they lie on)
  const NEAR = 10, FAR = 400000;
  const LAYER = 4;
  const HZ_R = 56000;   // the race horizon's distance (the fog's far end is 60000)
  const HD_SKY = /[?&]hdsky/.test(root.location ? root.location.search : '');
  const SUN_DIR = { value: new T.Vector3(0, 1, 0) };
  // Baked light (L): how much of the sky each place round the track sees, worked out once per track (bakeGI) and kept
  // in a coarse volume over it; the light from the sky is dimmed by it (corners, under bridges, beside buildings), and
  // the ground's colour, close under a place, lights faces turned away from the sky. The volume's layers sit side by
  // side in one 2D texture (giTiles of them across, down), each giRes.x by giRes.z texels.
  const GI_U = { tGI: { value: null }, giOn: { value: 0 }, giMin: { value: new T.Vector3() }, giSize: { value: new T.Vector3(1, 1, 1) },
    giRes: { value: new T.Vector3(1, 1, 1) }, giTiles: { value: new T.Vector2(1, 1) }, giAmt: { value: 1 }, giBounce: { value: 1.2 }, giDbg: { value: 0 }, giSoft: { value: 0 }, giTexW: { value: 1 } };
  const GI_GLSL = `uniform sampler2D tGI; uniform float giOn; uniform vec3 giMin; uniform vec3 giSize; uniform vec3 giRes; uniform vec2 giTiles; uniform float giAmt; uniform float giBounce; uniform float giDbg;
vec4 giTap( vec3 p ) {
  vec3 q = ( p - giMin ) / giSize * giRes - 0.5;
  float ly = clamp( q.y, 0.0, giRes.y - 1.0 ), l0 = floor( ly ), l1 = min( l0 + 1.0, giRes.y - 1.0 );
  vec2 xz = clamp( q.xz, vec2( 0.0 ), giRes.xz - 1.0 ) + 0.5, at = giTiles * giRes.xz;
  vec2 t0 = vec2( mod( l0, giTiles.x ), floor( l0 / giTiles.x ) ), t1 = vec2( mod( l1, giTiles.x ), floor( l1 / giTiles.x ) );
  return mix( texture2D( tGI, ( t0 * giRes.xz + xz ) / at ), texture2D( tGI, ( t1 * giRes.xz + xz ) / at ), ly - l0 );
}
`;
  const LINE_PX = { value: 0.3 };
  // the car select's picture (wall, curtains, carpet, turntable) for the cars' reflections there (on: car select only)
  const CARPIC = { tex: { value: null }, on: { value: 0 } };
  // ripples where a car went into the water: (x, z, seconds since, on), rings spreading over the reflection
  const RIPPLE = { value: [new T.Vector4(), new T.Vector4()] };
  // headlights (the night mockup, ?tod=night): the player's car's place (w 1: on) and heading
  const HEAD = { p: { value: new T.Vector4() }, d: { value: new T.Vector3() } };
  const TOD = (/[?&]tod=(dusk|night)/.exec(root.location ? root.location.search : '') || [])[1] || '';
  const SH_RANGE = { value: 1 };   // the sun's shadow camera, far minus near
  // the water's reflection (and its ripples): the whole scene drawn again, at half the picture's width and height, every other
  // picture; ?norefl: off, and the roads' with it (issue 37)
  const REFL_ON = !/[?&]norefl\b/.test(root.location.search);
  const NB = +((root.location && /[?&]nb=([\d.]+)/.exec(root.location.search)) || [0, 1.2])[1];   // shadow maps' offset along the normal (?nb=)
  const CAR_SH_R = 110, CAR_SH_N = 2048;   // each car's own shadow map (carSunsAt): its reach either side of the car (seen along the sun's rays its shadow is no larger than the car, however far off it falls), its texels
  const NEAR_SH_R = 1200, NEAR_SH_N = 4096, NEAR_AHEAD = 800;   // (4096 again: the track in blocks, it draws only the few round the camera; issue 37)   // the near map round the camera (a race: the scenery's shadows close by crisp), centred this far ahead
  const SH_FADE = { value: new T.Vector2(1e9, 2e9) };   // (a race: the shadows fade out between these distances from the camera, well inside the shadow map's reach)
  // (the shadow maps as depth pictures the graphics chip compares and filters itself: see shadowHw. A car's map, and in the
  // baked light's mode the sun's, are also read as plain depths: from their colour pictures, drawn as before)
  let SH_HW = false;
  let LEAN = false;
  let LIT = null; root.StuntsLight.use(l => { LIT = l; });   // (the light by the hour, while one is chosen: hires-light.js)
  const LOOK = { water: { value: 0 }, t: { value: 0 }, pan: { value: new T.Vector2() } };   // (the water moving, 0 or 1, and the time; the camera's way from picture to picture, for the edge fence: hires-material.js)
  const SH_RAW = { sun: { value: null }, c0: { value: null }, c1: { value: null } };
  const shHw = s => !SH_HW ? s : 'precision highp sampler2DShadow;\n' + s.replace('uniform sampler2D directionalShadowMap[', 'uniform sampler2DShadow directionalShadowMap[').split('sampler2D shadowMap').join('sampler2DShadow shadowMap').split('sampler2D depths').join('sampler2DShadow depths')
    .replace('return step( compare, unpackRGBAToDepth( texture2D( depths, uv ) ) );', 'return texture( depths, vec3( uv, compare ) );');   // (the renderer's own filter, the car select's stage: each texel compared at its middle)
  const NROOF = 16, ROOF = { a: { value: Array.from({ length: NROOF }, () => new T.Vector4(1, 1, 0, 0)) }, lo: { value: new Array(NROOF).fill(0) }, u: { value: new T.Vector4(1, 1, 0, 0) } };   // (u: the box round them all)   // the nearest tunnel roofs' extents (world x0, z0, x1, z1) and heights: under them, shade
  const CAR_P = { value: [new T.Vector4(), new T.Vector4()] };   // the cars' places (w 1: there): their sun shadows darker close to them   // lines' least width on screen, in the original's pixels (the track preview, seen from far: thinner)
  // water reflections (races): the scene mirrored in the water's level, drawn into a texture each frame; flat
  // faces in the scenery's water colour show it, more at a glancing angle
  // depth in the original look: distant things fade a little towards the sky near the horizon
  const DEPTH = { c: { value: new T.Color() }, near: { value: 4000 }, far: { value: 45000 }, amt: { value: 0 } };
  const CARENV = { tex: { value: null }, on: { value: 0 }, sky: { value: new T.Color(1, 1, 1) }, amt: { value: 0.18 } };   // (only ever darkens: kept light so the paint keeps its colour)
  const REFL = { tex: { value: null }, on: { value: 0 }, waterC: { value: new T.Color() }, res: { value: new T.Vector2(1, 1) }, level: { value: 0 } };   // world direction towards the sun (shadow normal offset)
  const CLOCK_SLEW = 0.05;  // the most the playback clock speeds up or slows down to keep its distance
  const PLAY_DELAY = 1.4;   // game frame periods the view plays behind the newest frame (smooth motion; 1.15 left about 7 ms for a
  // late frame: one came late, the motion stopped and jumped; issue 37)
  const CLIP = new T.Plane(new T.Vector3(0, 1, 0), 1e9);   // the reflection's clipping plane, always on (see reflect)
  const FOLLOW_LAG = 0.12;   // s: how far the chase camera trails the car's turns
  const MAX_SWING = 0.12;   // rad: the most it trails (keeps it out of walls and hills in tight turns)
  const CAM_OVER = 12;      // the chase camera's least height over the road behind the car (update_frame's 0xC)
  const CAM_DAMP = 0.09;    // s: damping of the game camera's distance and height, where it is lifted over the ground
  const PIPE_Y = 117.5, PIPE_IN = 88;   // a pipe's middle line over its foot, which is as far from its walls all round, and how far from it the chase camera may go (inPipe)
  const CHASE_UP = 50;      // the chase camera looks this far over the car's place (update_frame's 0x32)
  const LOOP_A = 40 * Math.PI / 180, LOOP_SIDE = -1, LOOP_PULL = 9;   // the climb from which it goes round a looping car, which way round, and how briskly (1/s)
  const SCENERY = ['desert', 'tropical', 'alpine', 'city', 'country'], NATIVE_H = [24, 29, 30, 20, 16];   // load_skybox's files, their pictures' heights
  // measured against the game's own horizon: the panorama column facing heading a (three.js, atan2(x, z)) is
  // 160 - a * 1024 / 360 (it scrolls 1024 columns per turn, the other way round)
  const HD_OFFSET = 160 / 1024;
  const HD_SCALE = 1.05;   // a reimagined panorama stands about this much higher than the original picture (rows / 155 rad)
  const ROW_ASPECT = 230 / 155;
  const SMOOTH_ANGLE = 38;  // degrees: car body faces bending less than this are shaded as one curved surface
  const WHEEL_Y = 6;        // a wheel's lowest point under its car's origin, its spring at rest (the game's own: 180h in 1/64 units, update_player_state)
  const BODY_LAG = 0.05;    // s: how fast a car's body follows its wheels (onRoad)
  const ROAD_Y = 2;         // and the game's road under the wheel, over the drawn one: as a race starts, on the flat (see onRoad)
  const CAR_Y = 7.35;       // height of a car's origin over the road, for a shape without wheels
  // the rank attribute: a face's decal rank (over the face it lies on, by its depth slope) times RANKS, plus its place in
  // its shape (coplanar faces of one shape: the later one, painted later by the original, wins by a fixed hair; by
  // the slope it pulled faces seen edge-on, a car's underside, through the bumper in front of it)
  const RANKS = 4096, TIE_D = 2e-7;
  // (stereo: half the distance between the eyes and the distance that lies in the screen's plane, in the game's units,
  // about 3 cm each: the eyes a thirtieth of that distance apart, the usual rule; ?eye=, ?eyeat= to try others)
  const STEREO_AT = +((/[?&]eyeat=([\d.]+)/.exec(root.location ? root.location.search : '') || [])[1] || 150), STEREO_EYE = +((/[?&]eye=([\d.]+)/.exec(root.location ? root.location.search : '') || [])[1] || STEREO_AT / 60);
  const ZSLICE = root.location ? (m => !m ? 1 : m[1] != null ? +m[1] : 4)(/[?&]zslice(?:=(\d+))?/.exec(root.location.search)) : 0;   // (see zWrap; one range as a rule, ?zslice=K more, ?zslice=0 the logarithmic depth written per pixel, as before)
  const ZVP = { value: new T.Vector2(1, 1) };   // the size of what is drawn into (zWrap): the bias's slope per pixel
  // the decals' depth bias without the log depth (zWrap): as the log depth's d0 - rk * (0.6 * min(fwidth(d0), cl) + 1e-5) - ti * TIE_D, where
  // d0 = log2(1 + w) / log2(FAR + 1), by the same displacement in distance, w * exp(-c * log2(FAR + 1) * ln 2), here in the vertex:
  // a perspective depth z_ndc = A + B / w moves by B * (exp(..) - 1) / w, affine on the screen (exact for the constant part); the
  // slope part from the face's plane (zN, through mvPosition), as fwidth(d0) of that plane. Orthographic (the baked light's
  // depth map): the window depth itself moved, as the log depth's gl_FragCoord.z was
  const ZL = (Math.log2(FAR + 1) * Math.LN2).toFixed(6);   // (the log depth's unit as a relative distance)
  const ZBIAS = (rank, spin, cl, nrm, pre = '') => !ZSLICE ? '' : `
#ifndef USE_LOGDEPTHBUF
{ ${pre}
  float zRk = floor((${rank} + 0.5) / ${RANKS}.0), zTi = ${rank} - zRk * ${RANKS}.0;
  vec3 zN = normalize(${nrm}); vec2 zS = 2.0 / (zVp * vec2(projectionMatrix[0][0], projectionMatrix[1][1])); float zG = dot(abs(zN.xy), zS);
  if (${spin}) {} else if (projectionMatrix[2][3] < -0.5) {
    // (the slope part: the log depth's rk * 0.6 * min(fwidth(d0), cl) varies over a face, and per vertex it can't be followed
    // (a decal and its base, triangulated apart, took different shares and the decal sank); here one value per plane,
    // the face's depth slope where it is nearest the eye (zG, G * w at w = its distance), never more than the clamp: the
    // same for a decal and the face under it, a whole rank between them)
    float zSl = ${cl == null ? 'zG' : `min(zG, ${cl} * ${ZL})`};
    gl_Position.z += projectionMatrix[3][2] * (exp(clamp((zRk * 1e-5 + zTi * ${TIE_D}) * ${ZL} + zRk * 0.6 * zSl, -20.0, 20.0)) - 1.0);
    // (and never less than four steps of the depth picture itself a rank (24 bits: 2^-23 here), or a detail far off is rounded into its base)
    gl_Position.z -= clamp(zRk, -1.0, 8.0) * 4.0 * 1.1920929e-7 * gl_Position.w;
  } else {
    float zFw = 0.5 * abs(projectionMatrix[2][2]) * zG / max(abs(zN.z), 1e-9);
    gl_Position.z -= 2.0 * (zRk * (0.6 * ${cl == null ? 'zFw' : `min(zFw, ${cl})`} + 1e-5) + zTi * ${TIE_D}) * gl_Position.w;
  }
}
#endif`;
  const GAME_FRAME = 36452 - 36132;   // offset of state.game_frame
  // palette colour -> linear, a little more saturated (punchier than the VGA palette)
  // The look: by default the original's (its palette colours exactly, flat, unlit, no textures or haze, its
  // sky and horizon), with sun shadows; ?realistic: lighting, textures, glossy cars, haze, ambient occlusion.
  const OG = !(root.location && /[?&]realistic/.test(root.location.search));
  const OG_SHADOW = 0.32;
  const SKY_WRAPS = 4;
  const SKY_NARROW = 1;   // the horizon's width shrunk by this, its height kept (1: the original's pixel proportions)   // times the horizon panorama goes round (1: the original's 1024 columns a turn, larger)
  const USE_STRIP = !!(root.location && /[?&]skystrip/.test(root.location.search));   // the horizon as a screen strip, as the original draws it
  // (the geometry helpers: hires-geom.js; the ghosts' store: hires-ghost.js)
  const { leaning, crumple, flatPanels, smoothNormals, dist, dot, planeOf, overlap, LINE_W, weld, line, sphere, cylinder, facePlane, backShows, cross3, SPHERE, viewSector, seeThrough, fence, popcount16, triArea, growInside, snapCorners, standsOver, closeDecalGaps, scale2x } = root.StuntsGeom, { ghostGet, ghostSet } = root.StuntsGhostDb;
  // the sun's shadow map for static pieces: their see-through (stippled) faces standing up cast no shadow (a fence's shadow is
  // its posts), as up close (dynShadow.noSee); lying flat facing up (a bridge's deck) they do, and a loop's all do (its ring
  // of road, connected): nocast 2, set per face in shapeGeo, the same rule as the pieces near the camera (DynBuf.fill)
  let _dns = null; const FAR_ONLY = { value: 0 };
  function depthNoSee() {
    if (_dns) return _dns;
    _dns = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }); _dns.customProgramCacheKey = () => 'dns';
    _dns.onBeforeCompile = sh => {
      sh.uniforms.farOnly = FAR_ONLY;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float pat; attribute float nocast; varying float vPatD; uniform float farOnly;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPatD = nocast > 2.5 ? ( farOnly > 0.5 ? 0.0 : pat ) : nocast > 1.5 ? 65535.0 : nocast > 0.5 ? 0.0 : pat;').replace('#include <project_vertex>', '#include <project_vertex>\nif ( nocast > 1.5 && nocast < 2.5 ) { mvPosition.z -= 8.0; gl_Position = projectionMatrix * mvPosition; }');   // (a see-through deck that casts: a few units farther from the sun in its map, so it shades the ground under it but not itself: in the sun's coarser map it did, and lit up in a step as the near map took over)   // (a tree on another piece, as a traffic island's: no shadow, see shape)
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vPatD;').replace('void main() {', 'void main() {\n  float pd = floor(vPatD + 0.5); if (pd < 65535.0) discard;');
    };
    return _dns;
  }
  // vector_op_unk2: a view direction -> sector 0..31 (15 round the level, 15 round looking up, then straight down, up)
  // a static shape's geometry with its block's own per-instance sector attribute (the shape's attributes shared); the block, gr, keeps a list of its own
  // (an instanced mesh for a block of the track: culled by its sphere round its copies (geometry.boundingSphere, world space);
  // rays tested against each copy with the shape's own sphere, as three.js does for one)
  const CHUNK_S = new T.Sphere();
  class ChunkMesh extends T.InstancedMesh {
    raycast(rc, out) { const g = this.geometry, s = g.boundingSphere;
      // (a ray that misses the whole chunk's sphere misses every piece in it: not tried piece by piece, as the tyre marks' and
      // the camera's rays down did with every piece of the track, several times a frame)
      if (s && g.ownSphere && s !== g.ownSphere && !rc.ray.intersectsSphere(CHUNK_S.copy(s).applyMatrix4(this.matrixWorld))) return;
      g.boundingSphere = g.ownSphere || null; try { super.raycast(rc, out); } finally { g.boundingSphere = s; } }
  }
  // (a block whose sphere is in sight, but none of its copies': not drawn. Few and far apart they leave much of it empty: one draw in eight on a full track)
  { const F = T.Frustum.prototype, whole = F.intersectsObject;
    F.intersectsObject = function (o) {
      if (!whole.call(this, o)) return false;
      const c = o.copies, P = this.planes; if (!c) return true;
      near: for (let i = 0; i < c.length; i += 4) {
        for (let k = 0; k < 6; k++) { const n = P[k].normal; if (n.x * c[i] + n.y * c[i + 1] + n.z * c[i + 2] + P[k].constant < -c[i + 3]) continue near; }
        return true;
      }
      return false;
    }; }
  // a shape's geometry without some of its faces, told by their rank attribute's values (a track piece's end faces buried
  // in the next piece, buildWorld); kept with the shape's, made once for each set
  const CUTS = new WeakMap();
  function withoutFaces(g, ids) {
    const key = [...ids].sort((a, b) => a - b).join('.'), made = CUTS.get(g) || new Map(); CUTS.set(g, made);
    if (made.has(key)) return made.get(key);
    const rk = g.getAttribute('rank'), keep = [], n = new T.BufferGeometry();
    for (let v = 0; v < rk.count; v++) if (!ids.has(rk.getX(v))) keep.push(v);
    for (const k in g.attributes) { const a = g.attributes[k], s = a.itemSize, arr = new a.array.constructor(keep.length * s);
      keep.forEach((v, j) => { for (let c = 0; c < s; c++) arr[j * s + c] = a.array[v * s + c]; }); n.setAttribute(k, new T.BufferAttribute(arr, s, a.normalized)); }
    const before = at => { let c = 0; while (c < keep.length && keep[c] < at) c++; return c; };
    for (const gr of g.groups) { const a = before(gr.start), b = before(gr.start + gr.count); if (b > a) n.addGroup(a, b - a, gr.materialIndex); }
    if (!g.boundingSphere) g.computeBoundingSphere(); if (!g.boundingBox) g.computeBoundingBox();
    n.userData = g.userData; n.boundingSphere = g.boundingSphere; n.boundingBox = g.boundingBox;   // (the whole shape's: its extent, as its other copies')
    made.set(key, n); return n;
  }
  function withSec(g, gr) {
    const n = new T.BufferGeometry(), { isec, sphere } = gr; (gr.own || (gr.own = [])).push(n); n.still = true;   // (still: three.js looks its attributes through once, not at every draw)
    for (const k in g.attributes) n.setAttribute(k, g.attributes[k]);
    n.setAttribute('isec', isec); for (const q of g.groups) n.addGroup(q.start, q.count, q.materialIndex); n.userData = g.userData; if (!g.boundingSphere) g.computeBoundingSphere(); n.boundingSphere = sphere || g.boundingSphere; n.ownSphere = g.boundingSphere; n.boundingBox = g.boundingBox;
    return n;
  }
  // a block of the last track let go, with all its geometries: a vertex array and a small buffer each stayed on the graphics chip for good at every
  // rebuild. The shape's attributes taken out first: they are shared with the shapes kept (geoCache) and the next track, and dispose() would free them
  function letGo(gr) { for (const g of gr.own || []) { for (const k of Object.keys(g.attributes)) if (k !== 'isec') g.deleteAttribute(k); g.dispose(); } gr.own = null; }
  const NOCULL = /[?&]nocull/.test(root.location ? root.location.search : '');   // (debug: no back-face culling)
  const NOSEC = /[?&]nosec/.test(root.location ? root.location.search : '');   // (debug: the facing test everywhere)
  const SLOPE_K = /[?&]noslope/.test(root.location ? root.location.search : '') ? 0 : 1.3;   // (hills shaded by the sun: how much a slope's angle to it lightens or darkens it; ?noslope: none, as the original)
  const GAPVIZ = /[?&]gapviz/.test(root.location ? root.location.search : '');   // (debug, tools/gaps.py: the sky in magenta, the horizon's pictures left out: what shows through a gap)
  const ONE_FRONT = /[?&]flipcull/.test(root.location ? root.location.search : '');   // (which winding faces the camera, the game's mirrored: checked against the original, e.g. the tunnel by the DEFAULT loop; ?flipcull for the other)
  const STEER_MAX = 0.55;   // the most the front wheels are shown turned (radians, about 32 degrees)
  const STEER_SHOW = 2.2;   // how much more the front wheels are shown turned than the game turns them
  const DEPTH_AMT = /[?&]nodepth/.test(root.location ? root.location.search : '') ? 0 : 0.3;   // the depth shading's strength (the most, far off)   // how much a sun shadow darkens a colour in the original look
  const lin = c => { const m = (c[0] + c[1] + c[2]) / 3; return [c[0], c[1], c[2]].map(v => OG ? v : Math.min(1, Math.max(0, m + (v - m) * 1.1))).map(v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); };
  // the game's camera matrix (16384ths) as a unit quaternion: unnormalised, slerp between two nearly equal
  // ones (|q| > 1, so their dot product is >= 1) returns the first unchanged: the camera then turns in steps
  const quat = R => new T.Quaternion().setFromRotationMatrix(mirror(R)).normalize();
  // how far a car's window laid on a panel is grown towards the panel's edges
  const GLASS_GROW = 0.85;

  // is the camera (in shape space) right at a primitive: within NEAR_FACE of its plane and over it?
  const NEAR_FACE = 40;
  function atCamera(p, c) {
    if (!p.nearPlane) {
      const t = p.tri, b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
      for (let i = 0; i < t.length; i += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], t[i + k]); b[k + 3] = Math.max(b[k + 3], t[i + k]); }
      let n = [0, 0, 0];
      if (t.length >= 9) { const u = [t[3] - t[0], t[4] - t[1], t[5] - t[2]], v = [t[6] - t[0], t[7] - t[1], t[8] - t[2]]; n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; }
      const l = Math.hypot(n[0], n[1], n[2]) || 1;
      p.nearPlane = { n: n.map(x => x / l), d: (n[0] * t[0] + n[1] * t[1] + n[2] * t[2]) / l, b };
    }
    const { n, d, b } = p.nearPlane, m = NEAR_FACE;
    if (Math.abs(n[0] * c[0] + n[1] * c[1] + n[2] * c[2] - d) > m) return false;
    return c[0] > b[0] - m && c[0] < b[3] + m && c[1] > b[1] - m && c[1] < b[4] + m && c[2] > b[2] - m && c[2] < b[5] + m;
  }

  const mirror = R => { const m = R.clone(), e = m.elements; e[2] = -e[2]; e[6] = -e[6]; e[8] = -e[8]; e[9] = -e[9]; return m; };
  // (the material: hires-material.js; a frame's shapes in one buffer: hires-dynbuf.js)
  const modernMaterial = root.StuntsMaterial({ PAINT: root.StuntsEdge && Object.assign({}, root.StuntsEdge.LOOK, { colour: lin(root.StuntsEdge.LOOK.colour) }), get SH_HW() { return SH_HW; }, get LEAN() { return LEAN; }, LOOK, OG, GI_U, SH_RAW, SUN_DIR, ROOF, LINE_PX, CAR_P, HEAD, RIPPLE, CARPIC, SH_RANGE, SH_FADE, REFL, DEPTH, CARENV, ZVP, ZBIAS, ZSLICE, ONE_FRONT, NOCULL, shHw, NROOF, OG_SHADOW, SLOPE_K, GI_GLSL, RANKS, TIE_D });
  const DynBuf = root.StuntsDynBuf({ atCamera, lin, NOSEC, RANKS, SMOOTH_ANGLE });
  // the tunnel roofs' extents in the world (x0, z0, x1, z1, the roof's underside), pieces that meet edge to edge at
  // the same height joined into one strip
  function roofStrips(roofs) {
    const v = new T.Vector3(), q = roofs.map(r => {
      const b = r.b; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
      for (const [x, z] of [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]]) { v.set(x, 0, z).applyMatrix4(r.m); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z); }
      return [x0, z0, x1, z1, v.set(0, b[4], 0).applyMatrix4(r.m).y, b[5] || 0];
    });
    const near = (a, b) => Math.abs(a - b) < 2;
    for (let joined = true; joined;) {
      joined = false;
      for (let i = 0; i < q.length && !joined; i++) for (let j = i + 1; j < q.length && !joined; j++) {
        const a = q[i], b = q[j]; if (!near(a[4], b[4]) || a[5] !== b[5]) continue;
        const alongZ = near(a[0], b[0]) && near(a[2], b[2]) && (near(a[3], b[1]) || near(b[3], a[1]));
        const alongX = near(a[1], b[1]) && near(a[3], b[3]) && (near(a[2], b[0]) || near(b[2], a[0]));
        if (alongZ || alongX) { q[i] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3]), a[4], a[5]]; q.splice(j, 1); joined = true; }
      }
    }
    q.n = roofs.length; return q;
  }

  root.HiresView = HiresView;
})(window);
