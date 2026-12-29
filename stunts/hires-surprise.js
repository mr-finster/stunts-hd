// The HD view's small surprise: "Each race" in the Effects menu (stuntsFx.each): another hour and other weather every race
// (surprise), or a day that passes, an hour on with every race (pass). LOOKS ONLY: nothing here is read by the game.
// Everything a race may need is made ready while the menus are up, one small piece a picture: a race starts no slower for it
'use strict';
(function (root) {
  const T = root.THREE, LI = root.StuntsLight, W = root.StuntsWeather; if (!T || !LI || !W) return;
  const FX = () => root.stuntsFx, HOURS = Object.keys(LI.HOURS), KINDS = Object.keys(W.WX), KEY = 'stunts-each', rnd = Math.random, ASKED = (/[?&]each=(same|surprise|pass)\b/.exec(root.location ? root.location.search : '') || [])[1], EACH = () => ASKED || FX().each;   // (the address's, whatever is chosen)
  const SU = root.StuntsSurprise = { now: null, next: null, longest: 0, each: EACH };
  // (test: the speed test's (perflog.js), in a race that stands still: the hours and weathers are the menu's then, not Each race's)
  SU.test = null;

  // ---- each race its own hour and weather ----
  // now: what this race has, in place of the menu's plain choice (which stays as it was chosen); next: what the coming one gets,
  // chosen as a race is over. The same race started again (R, or Re-Start Driving: the race routine is not left) and its replay keep theirs
  let racing = false, out = false, rest = [], going = null, ready = '', has = {}, turn = 0, hold = {}, view = null, last = null; try { last = JSON.parse(root.localStorage.getItem(KEY)); } catch (_) {}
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
  const due = () => !racing && !SU.test, lit = () => on() || !!LI.P;   // (what a race will need made ready; lit: Each race's, or the hour or weather chosen for all: more than the original's light needs)
  SU.wants = fx => { if (!SU.ahead()) return { hour: LI.want(fx), weather: W.want(fx) }; if (EACH() === 'surprise') W.learn(); return SU.next || (SU.next = pick()); };
  SU.racing = () => racing;
  // (the graphics chip lost and given back: all shaders went with it, made again)
  const stop = () => { if (going) going.return(); going = null; rest = []; };
  SU.lost = () => { going = null; rest = []; ready = ''; if (view && due()) SU.begin(view); };
  SU.begin = v => { view = v; if (!going) { going = steps(v); requestAnimationFrame(go); } };
  // (the page loads: what was chosen last time is known, and its shaders have the title and the menus to be made in: hires-view.js)
  SU.load = v => { if (due()) SU.begin(v); };
  // Before the game shows (main.js, its loading screen): all of it at once, as fast as the browser makes it, each shader drawn with once too. On a
  // first visit it stopped the title and the menus again and again. tell(how far, 0 to 1); true when all is made. (at most 20 seconds: the rest in the menus then, as ever)
  let boot = null;
  SU.boot = (v, tell) => new Promise(ok => {
    // (another tab looked at meanwhile: that time is not counted)
    let t0 = performance.now(), away = 0; const seen = () => { const t = performance.now(); if (document.hidden) away = t; else if (away) { t0 += t - away; away = 0; } }; document.addEventListener('visibilitychange', seen); if (document.hidden) away = t0;
    const end = all => { document.removeEventListener('visibilitychange', seen); boot = null; if (!all) { SU.begin(v); } try { if (all) v.prewarm(false); } catch (_) {} ok(all); };
    stop(); view = v; boot = { todo: 0, took: 0, late: 0, drawn: 0 }; const it = going = steps(v); let far = 0;
    const turn = () => {
      if (going !== it) return end(false); if (!away && performance.now() - t0 > 20000) { stop(); return end(false); }
      const t = performance.now(); let r; try { do r = it.next(); while (!r.done && !r.value && performance.now() - t < 24); } catch (_) { going = null; return end(false); }
      const b = boot, [left, of] = v.early.left(); far = Math.max(far, r.done ? 1 : b.late ? 0.6 + 0.4 * b.drawn / b.late : b.took ? 0.5 + 0.1 * b.took / (2 * b.todo) : of ? 0.1 + 0.4 * (of - left) / of * Math.min(1, b.todo / 20) : 0.02); tell(far);
      if (r.done) { going = null; return end(true); } requestAnimationFrame(turn);
    }; requestAnimationFrame(turn);
  });
  // (worker.js: out of a race; the race routine begins. live: driven, not a replay)
  // (a moment later: the race's last picture may still stand while the menu or the results come up)
  SU.menu = v => { view = v; racing = false; const n = ++turn; if (v.hourCan()) setTimeout(() => { if (n === turn && due()) { out = true; SU.begin(v); } }, n > 1 ? 1200 : 400); };
  SU.race = (v, live) => {
    // (not through yet, or just chosen: the rest handed over at once, to be made while the track is read)
    out = false; if (!going && v.hourCan() && due()) going = steps(v); for (let r; going && !(r = going.next()).done && !r.value;);
    if (v.r.domElement.hidden) for (const x of rest) if (x[2] === v.dyn.mesh && !x[3].transparent) v.first(...x);   // (nor all drawn: its first picture draws the others; what moves comes later, a stop while driving)
    rest = [];
    view = v; racing = true; turn++; stop();
    if (on() && v.hourCan()) { if (live || !SU.now) { SU.now = SU.next || pick(); last = SU.now; try { root.localStorage.setItem(KEY, JSON.stringify(last)); } catch (_) {} } v.setHour(); }
    SU.next = null; hold = {};
  };
  // (chosen in the Effects menu, fx.js: an hour or a weather for the race that is on; switched over: this race stays as it is)
  SU.chose = (k, v) => {
    const same = /^(shadows|refl|road)$/.test(k); if (!same && !/^(hour|weather|each)$/.test(k)) return;
    stop(); if (!same) SU.next = null;   // (same: other shaders, the same race)
    if (k === 'each') { last = null; try { root.localStorage.removeItem(KEY); } catch (_) {} hold = {}; SU.now = v === 'same' ? null : SU.now || (racing ? plain() : null); }
    else if (!same && on()) { if (!racing) hold[k] = v; if (SU.now) SU.now = Object.assign({}, SU.now, { [k]: v }); }
    if (view && !racing) setTimeout(() => { if (due()) SU.begin(view); }, 600);
  };
  // (the Effects menu's word on it)
  SU.note = small => !on() || !SU.now ? '' : racing ? small ? 'Above: this race\'s own.' : 'Above: what this race has. A restart keeps it.' : small ? 'Above: your last race\'s.' : 'Above: what your last race had.';

  // One piece a picture, while the page loads and the menus are up: the shaders' words, then what the weathers and the night are made of, then
  // each shader, handed over without waiting (hires-view.js early), and asked for once all are made (true: still being made)
  const go = () => {
    if (!going) return; if (document.hidden) { requestAnimationFrame(go); return; }
    const t = performance.now(); let r; do { const t1 = performance.now(); r = going.next(); SU.longest = Math.max(SU.longest, performance.now() - t1); } while (!r.done && !r.value && performance.now() - t < 4);
    if (r.done) { going = null; } else requestAnimationFrame(go);
  };
  function* steps(v) {
    const p = SU.wants(FX()); yield; if (lit() && (!LI.P || LI.madeAt !== LI.made)) { W.set(p.weather); LI.set(p.hour); } yield;   // (only for the shaders' words: the light itself changes as the race begins)
    const more = lit(), no = /[?&]norefl\b/.test(root.location.search), water = !no && FX().refl, road = more && !no && FX().road, wet = !more && water;   // (road, water: whose mirrors are wanted; the original's light has none on its roads. wet: that light, its water's mirror a picture in other steps of colour: shaders of its own)
    const key = [EACH(), EACH() === 'surprise' || p.weather, LI.writes, v.r.shadowMap.enabled].join(); if (key === ready && (!water || has.water) && (!road || has.road)) return;   // (a mirror switched off: nothing to make)
    const r = v.r, rt = new T.WebGLRenderTarget(1, 1), mir = new T.WebGLMultisampleRenderTarget(1, 1), pool = new T.WebGLRenderTarget(1, 1), one = (sc, cam, o, m, own) => { const was = o.material, t = r.getRenderTarget(); o.material = m; sc.traverse = f => f(o); if (own) r.setRenderTarget(own === true ? rt : own); try { r.compile(sc, cam); } catch (_) {} finally { delete sc.traverse; o.material = was; if (own) r.setRenderTarget(t); } };
    try {
    const todo = [], late = [], make = (f, ...x) => { todo.push(f); if (boot) boot.todo++; v.early.hand(f); if (x[0]) late.push(x); };
    if (FX().sky3d && root.StuntsClouds && !v.clouds3 && !/[?&]noclouds3d\b/.test(root.location.search)) { v.clouds3 = new root.StuntsClouds(v.scene); v.clouds3.show(false); yield; }
    const all = EACH() === 'surprise' ? KINDS : [p.weather], seen = new Map(), cars = o => o === v.dyn.mesh || o === v.dynCar.mesh;
    for (const f of [() => v.extras(), ...more ? [...LI.parts(v), ...W.parts(v, all)] : []]) { f(); yield; }
    // (each material once for what it is on: one thing, or many drawn at once; and its copy for the mirrors: the water's has all in it, the roads' the cars and the track)
    for (const [sc, cam, own] of [[v.scene, v.cam], [v.domeScene, v.cam], [v.skyScene, v.skyCam], ...more ? [...LI.scenes(r), ...W.scenes()] : []]) {
      const l = []; sc.traverse(o => { for (const m of [].concat(o.material || [])) for (const q of [m, (water || road && cars(o)) && m.userData.refl]) if (q) { const k = o.isInstancedMesh ? 1 : 2, had = seen.get(q) || 0; if (!(had & k)) { seen.set(q, had | k); l.push([o, q, own || q !== m && (road && cars(o) ? mir : true)]); } } });
      for (const [o, m, to] of l) { const c = wet && m !== o.material && ![].concat(o.material).includes(m); make(() => one(sc, cam, o, m, own || c), !c && to !== true && sc, cam, o, m, to); if (m !== o.material && water && cars(o)) late.push([sc, cam, o, m, pool]); if (wet && (sc === v.domeScene || o === v.boomFx.mesh || v.clouds3 && m === v.clouds3.mat)) { make(() => one(sc, cam, o, m, true)); if (sc === v.scene) late.push([sc, cam, o, m, pool]); } yield; }
    }
    // (the track, which is not there yet: a stand-in for its pieces, their mirrored copies, their shadows, and their depths before the headlights)
    const [mats, dns] = v.trackMats(), g = new T.BufferGeometry(), im = new T.InstancedMesh(g, mats[0], 1), dark = new T.Scene(); dark.fog = v.scene.fog; mir.texture.encoding = T.sRGBEncoding; if (more) pool.texture.encoding = T.sRGBEncoding;   // (pool: the water's mirror, its edges not smoothed, which a chip counts as another kind of picture)
    v.trackAttrs(g);
    for (const m of mats) for (const q of [m, (water || road) && m.userData.refl]) if (q) { make(() => one(v.scene, v.cam, im, q, wet && q !== m), (road || q === m) && v.scene, v.cam, im, q, q !== m && mir); if (q !== m && water) late.push([v.scene, v.cam, im, q, pool]); yield; }
    // (as the renderer draws a shadow map: no fog, a face from behind; the cars' by its own plain depths, one like them here, and by two lights only)
    if (r.shadowMap.enabled) {
      const sc = Object.create(v.scene, { fog: { value: null } }), D = SU.depths || (SU.depths = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })); dns.side = D.side = [T.BackSide, T.FrontSide, T.DoubleSide][mats[0].side];
      for (const [o, m, cam, to] of [[im, dns, v.cam, LI.blank(r).t], [v.dyn.mesh, D, v.cam], [v.dyn.mesh, D, v.carShCam]]) if (cam) { make(() => one(sc, cam, o, m, true), to && sc, cam, o, m, to); yield; }
    }
    if (v.dynCarSh) { const o = v.dynCarSh.mesh; make(() => one(v.scene, v.carShCam, o, o.material), v.scene, v.carShCam, o, o.material); }   // (and the picture they are drawn with)
    if (more) for (const o of [im, v.dyn.mesh]) { make(() => one(dark, v.cam, o, LI.heads, true), dark, v.cam, o, LI.heads, LI.headRT); yield; }
    { const hz = SU.hills || (SU.hills = v.horizonMesh(new T.Texture(), 1, 0, [0, 0, 0], 0)); v.domeScene.remove(hz); make(() => one(v.domeScene, v.cam, hz, hz.material), v.domeScene, v.cam, hz, hz.material); if (wet) make(() => one(v.domeScene, v.cam, hz, hz.material, true)); yield; }   // (and the far mountains, one shader whatever the scenery: kept, or it is let go of)
    // (twice: two things of the same words need one each, and only one waits)
    for (let i = 0; i < 2; i++) { if (i) for (const f of todo) { v.early.hand(f); yield; } for (const f of todo) { while (!v.early.done()) yield true; v.early.take(f); if (boot) boot.took++; yield; } }
    // (in the main menu, a still picture, the view's own not up: each drawn once unseen, the next when that is through. In the order a race wants them)
    const turns = [im, v.ground, v.dynCar.mesh, v.dome, SU.hills, null, v.dyn.mesh, v.cloudDyn.mesh, v.stage], at = x => { const i = turns.indexOf(x[2]); return i < 0 ? 5 : i; };
    rest = late.sort((a, b) => at(a) - at(b)); if (boot) boot.late = rest.length; while (rest.length) { while (!(out || boot) || !v.r.domElement.hidden || !v.early.idle()) yield true; if (boot) boot.drawn++; v.first(...rest.shift()); v.early.mark(); yield true; }
    if (key !== ready) has = {}; ready = key; has = { water: water || has.water, road: road || has.road };
    } finally { rt.dispose(); mir.dispose(); pool.dispose(); }
  }
})(typeof window !== 'undefined' ? window : globalThis);
