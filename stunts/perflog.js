// The performance log (issue 37): what happened to every picture of the last minute, as a file to send. Kept only while the
// performance box shows (?perf, the key left of 1), saved with Shift and that key or the box's button; tools/perflog.mjs reads it. A rate alone
// hides what the eye sees: 120 a second counts the screen's refreshes, not the pictures drawn, nor whether what they show moves on
// evenly. So for each refresh: was a picture drawn, how long the processor and each part of the graphics chip's work took, how far
// the view's own clock and the camera moved on, what the game had delivered; what ran at that moment (every setting as chosen, and
// as it really was); and what else happened then (the picture's size changed, a shader made, a long task). And a speed test, at the
// end of this file: each setting switched in turn, and what it costs. Nothing about the player: the computer's graphics chip,
// browser and screen, the game's settings, and of the track its scenery, how many pieces it has, whether there is water, and where the
// camera was in each picture (so the way driven could be drawn from it).
'use strict';
(function (root) {
  const COLS = ['t', 'start', 'drew', 'js', 'view', 'gf', 'arrived', 'clock', 'ease', 'period', 'late', 'x', 'y', 'z', 'yaw', 'pitch', 'px', 'turn', 'calls', 'tris', 'heap', 'slept', 'fid', 'display', 'rest', 'bits', 'parts'];
  const C = COLS.length, N = 120 * 75, iOf = Object.fromEntries(COLS.map((c, i) => [c, i])), Q = location.search, clock = () => performance.now();
  let rows = null, n = 0, gpu = null, events = [], was = {}, obs = null, T = null, last = null;   // (T: the speed test under way, last: what the last one found)
  const ev = (what, more) => { events.push([+clock().toFixed(1), what, more == null ? '' : more]); if (events.length > 1500) events.shift(); };

  // ---- the page's own time: by part of the picture (hires-view.js profInit), the race display, and every other script's work at
  // each refresh, by the script's file. Added up second by second: [when, pictures, { part: [ms in all, the worst one] }]
  let names = [], page = [], sec = null, rest = 0, shown = 0, mask = 0, undo = [];
  const bit = k => { let i = names.indexOf(k); if (i < 0 && names.length < 50) i = names.push(k) - 1; return i; };
  const took = (k, ms) => { if (sec) { const s = sec[2][k] || (sec[2][k] = [0, 0]); s[0] += ms; if (ms > s[1]) s[1] = ms; } };
  const parts = p => { if (T) { T.seen = Object.assign({}, T.had, p); T.had = p; return; } mask = 0; for (const k in p) { const i = bit(k); if (i >= 0) mask += 2 ** i; took('3D view: ' + k, p[k]); } };
  // (put round what is there while the log is kept, and taken off with it: nothing of this runs otherwise)
  function hook() {
    const wrap = (o, k, k2, add) => { if (!o || typeof o[k] !== 'function') return; const f = o[k]; o[k] = function () { const t = clock(); try { return f.apply(this, arguments); } finally { const d = clock() - t; took(k2, d); add(d); } }; undo.push(() => { o[k] = f; }); };
    wrap(typeof StuntsHud !== 'undefined' ? StuntsHud : root, typeof StuntsHud !== 'undefined' ? 'draw' : 'drawHud', 'race display', d => { shown += d; });
    const raf = root.requestAnimationFrame, whose = new WeakMap();
    root.requestAnimationFrame = f => {
      if (f === root.frame) return raf.call(root, f);   // (main.js's own, the picture: timed as a whole there)
      let w = whose.get(f); if (!w) { const m = [...new Error().stack.matchAll(/([\w-]+)\.js\b/g)].map(x => x[1]).find(x => x !== 'perflog'); whose.set(f, w = 'script: ' + (m || 'other')); }
      return raf.call(root, t => { const a = clock(); try { f(t); } finally { const d = clock() - a; rest += d; took(w, d); } });
    };
    undo.push(() => { root.requestAnimationFrame = raf; });
  }

  // ---- what is chosen and what runs. Chosen: all of the Effects menu's settings, whatever is in there, and the page's own few
  const hc = document.getElementById('hud'), has = re => re.test(Q), g8 = k => mem[(StuntsCode.DSEG << 4) + StuntsCode.SYM[k]];
  function chosen() {
    const o = Object.assign({}, root.stuntsFx); for (const k in o) if (o[k] && typeof o[k] === 'object') o[k] = JSON.stringify(o[k]);
    return o;
  }
  const low = () => root.stuntsFxLow ? root.stuntsFxLow() : 0, noUrl = s => String(s).replace(/\w+:\/\/\S+/g, '').slice(0, 80);
  // (as it really is this moment, asked of the parts themselves, each there or not)
  let smooth = null;
  function running() {
    const v = view, L = root.StuntsLight, W = root.StuntsWeather, SU = root.StuntsSurprise, lit = !!(L && L.on && !L.off), FX = root.stuntsFx || {}, race = !!v.raceView, r = {};
    r.state = !race || glCanvas.hidden ? 'menu' : g8('game_replay_mode') ? 'replay' : root.stuntsPaused ? 'paused' : 'driving';
    r.look = OG_MODE ? 'original' : 'HD'; r.size = glCanvas.width + 'x' + glCanvas.height; r.sharpness = +res.k.toFixed(3); r.everyRefresh = !!v.everyRefresh; r.glasses = ['off', 'red and cyan', 'side by side'][root.stuntsStereo | 0]; r.stepsDown = low();
    r.sound = typeof SOUND === 'undefined' || !SOUND ? 'off' : typeof actx === 'undefined' || !actx || actx.state !== 'running' ? 'not playing' : SOUND === 'pc' ? 'PC speaker' : SOUND === 'mt' ? 'MT-32 (' + noUrl(root.stuntsMt32 ? stuntsMt32.state : '') + ')' : root.stuntsCard && stuntsCard.on ? 'own card' : 'AdLib';
    r.smoothEdges = smooth == null ? smooth = v.r.getContext().getContextAttributes().antialias : smooth;
    if (r.state === 'menu') return r;
    r.camera = ['in the car', 'high', 'chase', 'TV'][v.cur && v.cur.mode] || 'other'; r.dashboard = !!g8('dashb_toggle'); r.display = !!hc && !hc.hidden && !has(/[?&]nohud/);
    r.hour = lit && !(L.own === false && L.name === 'day') ? L.name : v.giOn && v.giAvail !== false ? 'baked light' : 'original';   // (a weather with the original light chosen: drawn by day's sums, L.own false)
    r.moon = lit && L.P && L.P.moon ? L.moon : 0; r.lamps = !!(lit && L.P && L.P.lamps);
    r.weather = lit && W ? W.name : 'clear'; r.models = v.detailOn || /detail/.test(v.madeFor) ? 'detailed' : 'original';   // (what the track's pieces were really made with)
    r.eachRace = SU ? SU.each() || 'same' : 'same'; r.shadows = !!v.r.shadowMap.enabled;
    r.waterReflections = !!FX.refl && low() < 1 && !has(/[?&]norefl\b/); r.waves = !!FX.waves && (r.waterReflections || !!lit); r.crumpling = !!FX.crumple; r.dust = !!FX.dust; r.explosions = FX.boom ? 'HD' : 'original'; r.grass = !!v.grass;
    r.clouds = v.clouds3 && v.clouds3.meshes[0].visible ? 'solid' : 'flat'; if (W && W.deck && W.deck.meshes[0].visible) r.clouds += ' and a deck';
    // (the roads' own mirror picture, and the two small passes that smear what stands far off into it)
    r.roadReflections = !!(W && W.U && W.U.weRoad.value > 0); r.farOnRoad = !!(W && W.U && W.U.weSoft.value > 0);
    Object.assign(r, track(v)); r.notAsChosen = why(FX, r);
    return r;
  }
  // (what the track is made of, once a track: as the game keeps it, 30 by 30 squares of pieces, the scenery, 30 by 30 of land)
  let trk = null;
  function track(v) {
    if (trk && trk.ver === v.worldVer) return trk.is;
    const S = StuntsCode.SYM, far = k => (v.rw(S[k] + 2) << 4) + v.rw(S[k]), e = far('td14_elem_map_main'), t = far('td15_terr_map_main'), is = {}; let p = 0, w = 0;
    for (let i = 0; i < 900; i++) { if (mem[e + i] && mem[e + i] < 0xFD) p++; if (mem[t + i] >= 1 && mem[t + i] <= 5) w++; }
    is.scenery = ['desert', 'tropical', 'alpine', 'city', 'country'][mem[e + 900]] || 'other'; is.pieces = p; is.waterSquares = w;
    trk = { ver: v.worldVer, is }; return is;
  }
  // what is not as it was chosen, and why
  function why(FX, r) {
    const out = [], by = (k, re, off, self) => { if (off) out.push(k + ': ' + (has(re) ? 'the address' : self)); };
    const slow = 'by itself, pictures still came late at the lowest sharpness', each = r.eachRace !== 'same' ? 'Each race: ' + r.eachRace : 'not running';
    by('shadows', /[?&]noshadow\b/, FX.shadows && !r.shadows, slow); by('water reflections', /[?&](norefl|lite)\b/, FX.refl && !r.waterReflections, slow);
    by('road reflections', /[?&](norefl|lite)\b/, FX.road && !r.roadReflections, low() ? slow : /^(original|baked light)$/.test(r.hour) ? 'none in this light' : 'not running');
    by('hour', /[?&]hour=/, (FX.hour || 'original') !== r.hour, r.eachRace === 'same' && (FX.hour || 'original') === 'original' && r.weather !== 'clear' ? 'a weather needs the light by the hour, so midday\'s' : each); by('each race', /[?&]each=/, (FX.each || 'same') !== r.eachRace, 'not running'); by('weather', /[?&]weather=/, (FX.weather || 'clear') !== r.weather, each);
    by('models', /[?&]nodetail\b/, FX.detail !== undefined && !!FX.detail !== (r.models === 'detailed'), 'not running'); by('clouds', /[?&]noclouds3d\b/, FX.sky3d && /^flat/.test(r.clouds), 'none on this track, or not running');
    by('full refresh rate', /[?&]lite\b/, FX.fast && !r.everyRefresh && res.disp < 10, 'by itself, pictures came late'); by('full resolution', /[?&]full\b/, !FX.full && has(/[?&]full\b/), ''); by('sharpness', /[?&]lite\b/, r.sharpness < 0.999 && !FX.full, 'by itself, pictures came late');
    if (FX.waves && !r.waves) out.push('waves: need the water reflections');
    if (FX.aa !== undefined && !!FX.aa !== r.smoothEdges) out.push('smooth edges: after a reload'); if (FX.mt32 && !/^MT|^off|^not/.test(r.sound)) out.push('MT-32: after a reload');
    if (FX.card !== false && r.sound === 'AdLib') out.push('sound card: ' + (has(/[?&]adlib\b/) ? 'the address' : root.stuntsCard && stuntsCard.error ? noUrl(stuntsCard.error) : 'not running'));
    return out.join('; ');
  }
  // (each change, with its time: [when, 'chosen' or 'running', which, what it was, what it is]. What stood at the log's start is worked back from now)
  let now = null, changes = [], drove = null;   // (drove: as it last was in a race, for a log saved from a menu)
  function look() {
    const is = { chosen: chosen(), running: running() }, t = +clock().toFixed(1);
    if (now) for (const s of ['chosen', 'running']) { const a = now[s], b = is[s]; for (const k in b) if (a[k] !== b[k]) changes.push([t, s, k, a[k], b[k]]); for (const k in a) if (!(k in b)) changes.push([t, s, k, a[k], undefined]); }
    if (changes.length > 4000) changes.splice(0, changes.length - 4000);
    now = is; if (is.running.state !== 'menu') drove = is;
  }
  function backTo(t) {
    const s = { chosen: Object.assign({}, now.chosen), running: Object.assign({}, now.running) }, since = [];
    for (let i = changes.length - 1; i >= 0 && changes[i][0] >= t; i--) { const c = changes[i]; since.unshift(c.map(x => x === undefined ? null : x)); if (c[3] === undefined) delete s[c[1]][c[2]]; else s[c[1]][c[2]] = c[3]; }
    return { start: s, changes: since };
  }

  // one refresh of the screen (main.js frame): t its time, drew whether a picture was drawn, js the page's own time on it
  function tick(t, drew, js) {
    if (!rows) return;
    if (T) { T.tick(drew, js); rest = shown = 0; return; }   // (the speed test keeps its own book; the drive before it stays in the log)
    const o = (n % N) * C, v = view, r = v && v.r, e = v && v.cam && v.cam.matrixWorld.elements, c = v && v.camPos, put = (k, x) => { rows[o + iOf[k]] = x == null ? NaN : x; };
    for (let i = 0; i < C; i++) rows[o + i] = NaN;
    if (!sec || t - sec[0] >= 1000) { sec = [Math.round(t), 0, {}]; page.push(sec); if (page.length > 80) page.shift(); }
    put('t', t); put('start', clock() - t - (js || 0)); put('drew', drew ? (v && v.raceView && !OG_MODE ? 2 : 1) : 0); put('px', glCanvas.width * glCanvas.height); put('slept', k[1037]); put('rest', rest); rest = 0;
    if (drew) {
      sec[1]++; took('picture', js); put('js', js); put('view', v && v.prof ? v.prof.last : NaN); put('fid', v && v.prof ? v.prof.fid : NaN); put('display', shown); put('parts', mask); shown = mask = 0;
      const h = v && v.hist && v.hist[v.hist.length - 1];
      if (h) { put('gf', h.gf); put('arrived', h.arr); }
      put('clock', v && v.playT); put('ease', v && v.easeA); put('period', v && v.period); put('late', v && v.late);
      if (c && e) { put('x', c.x); put('y', c.y); put('z', c.z); put('yaw', Math.atan2(-e[8], -e[10])); put('pitch', Math.asin(Math.max(-1, Math.min(1, -e[9])))); }
      put('turn', v && v.shTurn); put('bits', v && v.boomFx && v.boomFx.parts ? v.boomFx.parts.length : 0);
      if (r) {
        put('calls', r.info.render.calls); put('tris', r.info.render.triangles);
        const now = { size: glCanvas.width + 'x' + glCanvas.height, shaders: r.info.programs.length, geometries: r.info.memory.geometries, textures: r.info.memory.textures };
        for (const q in now) if (was[q] !== undefined && was[q] !== now[q]) ev(q, was[q] + ' > ' + now[q]); was = now;
      }
      if (v && v.modern) look();
      if (performance.memory) put('heap', performance.memory.usedJSHeapSize / 1048576);
    }
    n++;
  }
  // a part of a picture's time on the graphics chip, when its clock answers (hires-view.js profInit): some pictures later (null: no answer to go by)
  function gpuTime(fid, cat, ms, wait) {
    if (T && fid >= T.fid0) { T.gpu(fid, cat, ms); return; }
    if (!gpu) return; let g = gpu.get(fid); if (!g) { gpu.set(fid, g = {}); if (gpu.size > N) gpu.delete(gpu.keys().next().value); }
    if (ms == null) g.lost = 1; else g[cat] = (g[cat] || 0) + ms; g.wait = +wait.toFixed(1);
  }
  function on(yes) {
    if (yes === !!rows) return;
    if (T) T.halt('the box was closed');
    for (const f of undo.splice(0)) f();
    rows = yes ? new Float64Array(N * C) : null; gpu = yes ? new Map() : null; n = 0; events = []; was = {}; page = []; sec = null; names = []; now = drove = null; changes = []; trk = null;
    root.perfLog = yes ? { tick, gpuTime, page: parts, still: false } : null; if (yes) hook();
    if (obs) { obs.disconnect(); obs = null; }
    // (a long task: over 50 ms at one go; where the browser says so, whose, by the script's file)
    if (yes) try { const loaf = (PerformanceObserver.supportedEntryTypes || []).includes('long-animation-frame');
      obs = new PerformanceObserver(l => { if (!T) for (const x of l.getEntries()) { const s = (x.scripts || []).slice().sort((a, b) => b.duration - a.duration)[0], f = s && (/([\w-]+\.js)\b/.exec(s.sourceURL || '') || [])[1]; ev('long task', Math.round(x.duration) + ' ms from ' + x.startTime.toFixed(0) + (f ? ', ' + f + ' ' + Math.round(s.duration) + ' ms' : '')); } }); obs.observe({ entryTypes: [loaf ? 'long-animation-frame' : 'longtask'] }); } catch (_) {}
  }
  addEventListener('resize', () => { if (T) T.halt('the window changed'); if (rows) ev('window', innerWidth + 'x' + innerHeight); });
  document.addEventListener('fullscreenchange', () => { if (rows) ev('fullscreen', !!document.fullscreenElement); });
  // the address's switches, and nothing else that may stand in it: a value only when it is numbers or one of the switches' own words
  const SAID = /^([\d.,-]{1,24}|original|day|sunset|dusk|night|clear|cloudy|rain|fog|snow|storm|same|surprise|pass|curve|flat|crisp|map)$/;
  const address = () => [...new URLSearchParams(Q)].filter(([k]) => /^[a-z0-9]{1,16}$/i.test(k)).map(([k, v]) => SAID.test(v) ? k + '=' + v : k).map((s, i) => (i ? '&' : '?') + s).join('');
  // the sound: how far behind the picture it runs, and where the browser counts them the gaps in it. The synthesiser runs on a thread of its own
  function sound() {
    if (typeof actx === 'undefined' || !actx) return null;
    const o = { state: actx.state, rate: actx.sampleRate, delayMs: +(((actx.baseLatency || 0) + (actx.outputLatency || 0)) * 1000).toFixed(1) }, p = actx.playbackStats || actx.playoutStats;
    if (p) try { const j = p.toJSON ? p.toJSON() : p; for (const k in j) if (typeof j[k] === 'number') o[k] = +j[k].toFixed(3); } catch (_) {}
    // (cardLoad, adlibLoad: how much of its thread's time each took when last measured, 0.05 a twentieth: stuntsCard.measure, asked for below)
    if (root.stuntsCard) { for (const k in stuntsCard.loads || {}) o[k + 'Load'] = +stuntsCard.loads[k].toFixed(3); } return o;
  }
  setInterval(() => { if (root.perfLog && !T && typeof stuntsCard !== 'undefined' && running().state === 'driving') stuntsCard.measure(); }, 20000);
  function data() {
    const gl = view.r.getContext(), di = gl.getExtension('WEBGL_debug_renderer_info'), m = Math.min(n, N), out = [];
    for (let i = n - m; i < n; i++) { const o = (i % N) * C, a = []; for (let j = 0; j < C; j++) { const x = rows[o + j]; a.push(x !== x ? null : +x.toFixed(j === iOf.yaw || j === iOf.pitch || j === iOf.ease ? 5 : 2)); } out.push(a); }
    // (the chip's times: picture: [until its answer came, part, ms, part, ms ...], the parts by their place in the list)
    const first = m ? out[0][iOf.fid] || (out.find(a => a[iOf.fid] != null) || [])[iOf.fid] || 0 : 0, G = {}, t0 = m ? out[0][0] : 0;
    for (const [f, g] of gpu) if (f >= first && !g.lost) { const a = [g.wait]; for (const k in g) if (k !== 'wait') { const i = bit(k); if (i >= 0) a.push(i, +g[k].toFixed(3)); } G[f] = a; }
    // (the screen's rate: the middle one of the last gaps between refreshes; res.disp leans to the short ones, on purpose, and says which gaps are of one refresh: a slow computer misses some)
    const gaps = out.slice(-120).map((a, i, l) => i ? a[0] - l[i - 1][0] : 0).filter(x => x > 2 && x < res.disp * 1.3).sort((a, b) => a - b);
    if (!now) look(); const st = backTo(t0), S = view.sun && view.sun.shadow;
    return { log: 'stunts-perf', v: 2, saved: new Date().toISOString(), at: +clock().toFixed(1),
      version: (root.StuntsSetup && StuntsSetup.version || '') + ' ' + root.stuntsBuild, game: StuntsCode.VER ? StuntsCode.VER.name : 'Stunts 1.1', address: address(),
      browser: navigator.userAgent, app: !!root.stuntsHost, cores: navigator.hardwareConcurrency, memoryGB: navigator.deviceMemory,
      gpu: di ? gl.getParameter(di.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), samples: gl.getParameter(gl.SAMPLES), gpuClock: !!(view.prof && view.prof.gpu),
      screen: [screen.width, screen.height], window: [innerWidth, innerHeight], pixelRatio: devicePixelRatio, fullscreen: !!document.fullscreenElement, touch: navigator.maxTouchPoints > 0, refreshMs: +(gaps[gaps.length >> 1] || res.disp).toFixed(3),
      picture: [glCanvas.width, glCanvas.height], display: [hc.width, hc.height], res: { kmax: res.kmax, k: res.k, kmin: res.kmin, hold: res.hold, fast: res.fast }, stereo: root.stuntsStereo | 0,
      shadowMaps: { track: S && S.mapSize.x, near: view.nearSun && view.nearSun.shadow.mapSize.x, car: view.carSuns && view.carSuns[0].shadow.mapSize.x }, sound: sound(),
      effects: root.stuntsFx, now, race: now.running.state === 'menu' ? drove : undefined, start: st.start, changes: st.changes, speed: last, parts: names, page: page.filter(p => p[0] >= t0 - 1000).map(p => [p[0], p[1], Object.fromEntries(Object.entries(p[2]).map(([k, x]) => [k, [+x[0].toFixed(2), +x[1].toFixed(2)]]))]),
      cols: COLS, rows: out, graphics: G, events: events.filter(e => e[0] >= t0) };
  }
  function save() {
    if (!rows || !n && !last) return false;
    const b = new Blob([JSON.stringify(data())], { type: 'application/json' }), d = new Date(), z = x => String(x).padStart(2, '0'), a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = `stunts-perf-${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return n ? Math.round((rows[((n - 1) % N) * C] - rows[(Math.max(0, n - N) % N) * C]) / 1000) : 0;
  }
  // for the box, over the last second or so: pictures drawn, and the share of them that moved on by more or less than their time
  function recent(ms = 1000) {
    if (!rows || !n || T) return null;
    let pics = 0, bad = 0, seen = 0, late = null; const end = rows[((n - 1) % N) * C];
    for (let i = n - 1; i >= Math.max(0, n - N); i--) { const o = (i % N) * C, t = rows[o]; if (end - t > ms) break; if (!rows[o + iOf.drew]) continue; pics++;
      const c = rows[o + iOf.clock]; if (late && c === c && rows[o + iOf.drew] === 2) { seen++; const dt = late[0] - t, dc = late[1] - c; if (Math.abs(dc - dt) > 4) bad++; } late = [t, c]; }
    return { pics: pics * 1000 / ms, uneven: seen ? bad / seen : 0 };
  }

  // ---- The speed test: what slows it down. The race stands still, one view, the picture's own size; each setting is switched from what
  // it is now to the other thing and back again, several rounds of it, each try measured against the picture as it was just before and
  // just after: a chip growing warm, or changing its speed, is the same for all three. The first pictures after each switch are left
  // out (shaders are made then), and the shadow maps are drawn as often as when driving, though nothing moves. All as it was afterwards, whatever ends it
  const HOURS = ['original', 'day', 'sunset', 'dusk', 'night'], WEATHERS = ['clear', 'cloudy', 'rain', 'fog', 'snow', 'storm'];
  // (settings a still picture says nothing about; any other that is on or off is tried, those added later too)
  const NOT = { auto: 'not a part of the picture', fast: 'how many pictures, not what one costs', each: 'chooses the hour and the weather, tried themselves', aa: 'needs a reload: compare two logs', mt32: 'sound, on a thread of its own: its load is in the log', card: 'sound, on a thread of its own: its load is in the log',
    boom: 'only shows in a crash', crumple: 'only shows in a crash', dust: 'only shows while driving', rumble: 'a gamepad\'s motors, not a part of the picture', grass: 'an experiment, not in the menu' };
  // (where the running state shows whether a switch took hold)
  const SHOWS = { hour: 'hour', weather: 'weather', shadows: 'shadows', refl: 'waterReflections', road: 'roadReflections', detail: 'models', sky3d: 'clouds', waves: 'waves', full: 'size', half: 'size' };
  const WORDS = { shadows: 'shadows', refl: 'water reflections', road: 'road reflections', waves: 'moving water', sky3d: 'clouds with depth', detail: 'detailed models', full: 'full resolution', boom: 'HD explosions', crumple: 'car crumpling', dust: 'dust and tyre smoke', far: 'far things on the road', fast: 'full refresh rate', auto: 'lower when slow', aa: 'smooth edges', card: 'new sound card', mt32: 'MT-32 music', rumble: 'rumble' }, called = x => x.name ? x.name : x.kind === 'switch' ? WORDS[x.set] || x.set : x.set === 'hour' && x.to === 'original' ? 'ray tracing off' : x.to;
  const mid = a => { a = a.slice().sort((x, y) => x - y); const h = a.length >> 1; return a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2; }, mean = a => a.reduce((s, x) => s + x, 0) / a.length;
  // The sums, by themselves: legs, in the order run: { i: which try (-1: as it is now), chip: [ms of each picture], page: [...] }; tries of them.
  // Pictures by fours (the shadow maps and the mirror take turns over two or four), the middle one of the fours' means: one hitch counts for nothing
  function judge(legs, tries) {
    const val = a => { const g = []; for (let i = 0; i + 4 <= a.length; i += 4) { const f = a.slice(i, i + 4); if (f.every(x => x != null && x === x)) g.push(mean(f)); } return g.length ? mid(g) : NaN; };
    const out = {}, V = {};
    for (const w of ['chip', 'page']) {
      const v = V[w] = legs.map(l => val(l[w])), base = v.filter((x, j) => legs[j].i < 0 && x === x), D = Array.from({ length: tries }, () => []), wob = [];
      for (let j = 1; j + 1 < legs.length; j++) if (legs[j].i >= 0 && legs[j - 1].i < 0 && legs[j + 1].i < 0) { const d = v[j] - (v[j - 1] + v[j + 1]) / 2; if (d === d) D[legs[j].i].push(d); if (v[j - 1] === v[j - 1] && v[j + 1] === v[j + 1]) wob.push(Math.abs(v[j + 1] - v[j - 1])); }
      const sd = d => { const m = mean(d); return Math.sqrt(d.reduce((s, x) => s + (x - m) ** 2, 0) / (d.length - 1)); }, sds = D.filter(d => d.length > 1).map(sd);
      const floor = Math.max(wob.length ? mid(wob) / 2 : 0, sds.length ? mid(sds) : 0);   // (how far the unchanged picture wanders from one turn to the next, and a try from round to round: three rounds that agree by luck prove nothing)
      out[w] = { all: base.length ? mid(base) : null, first: base[0], last: base[base.length - 1], floor, tries: D.map(d => { if (!d.length) return null; const by = mid(d), off = d.length > 1 ? Math.max(sd(d), floor) / Math.sqrt(d.length) : Math.max(floor, Math.abs(by)); return { by, off, each: d }; }) };
    }
    return out;
  }
  const sure = x => !x || x.by == null ? 'not measured' : Math.abs(x.by) < Math.max(2 * x.off, 0.02) ? 'too little to tell' : Math.abs(x.by) < 5 * x.off ? 'fairly sure' : 'sure';

  const pressP = () => { const e = { code: 'KeyP', key: 'p', repeat: false, preventDefault() {} }; key(e, true); setTimeout(() => key(e, false), 80); };
  let panel = null; const shut = () => { if (panel) panel.remove(); panel = null; };
  // (drawn with the page's kit, ui.js: a display, its lines again only where they changed. Costs to the left of a name: a row of a table)
  function show(text, ...buttons) {   // (over everything while the test runs: no tap or click reaches the game, which would drive on)
    shut(); const p = panel = document.createElement('div'); p.id = 'speedtest'; const busy = !!T;
    p.style.cssText = 'position:fixed;inset:0;z-index:30;display:flex;align-items:flex-end;justify-content:center;touch-action:manipulation;padding:max(8px,env(safe-area-inset-top)) max(8px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(8px,env(safe-area-inset-left));box-sizing:border-box;cursor:auto;pointer-events:' + (busy ? 'auto' : 'none');
    const b = document.createElement('div'), sign = StuntsUI.sign(); b.style.cssText = 'pointer-events:auto;max-width:100%;max-height:100%;overflow:auto;scrollbar-width:none';
    const put = s => {
      const u = StuntsRace.px(), W = Math.min(250, Math.floor((innerWidth - 16) / u)), { yellow: YEL, teal: TEAL } = StuntsUI.COL;
      sign.show(StuntsUI.plain(s).split('\n').flatMap((l, i) => { const m = /^\s+([+-][\d.]+)\s+(.*)$/.exec(l); return m ? StuntsUI.lines(m[2], W - 50, StuntsUI.slim()).map((q, j) => j ? [[q, TEAL, 36]] : [[m[1], YEL], [q, TEAL, 36]]) : StuntsUI.lines(l, W - 14, StuntsUI.slim()).map(q => [[q, i ? TEAL : YEL]]); }), u, W);
    };
    put(text); b.append(sign.el, row(...buttons)); p.append(b); document.body.append(p); quiet(p); return { set textContent(s) { put(s); } };
  }
  const quiet = el => { for (const e of ['pointerdown', 'pointerup', 'pointermove', 'click', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'wheel']) el.addEventListener(e, x => x.stopPropagation(), { passive: true }); };
  // (big enough for a finger; [what it says, what it does]. fit: again in dots of the size they are now)
  function row(...bs) {
    const d = document.createElement('div'), all = bs.map(([name, f]) => { const b = StuntsUI.button(name); b.el.style.position = 'relative'; b.el.addEventListener('click', () => { b.el.blur(); f(); }); d.append(b.el); return b; });
    d.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;pointer-events:auto;width:max-content;max-width:100%;cursor:auto';
    d.fit = () => { const u = StuntsRace.px(), h = Math.max(18, matchMedia('(pointer: coarse)').matches ? Math.ceil(40 / u) : 0); for (const b of all) b.at(Math.max(b.need, h), h, u); }; d.fit();
    quiet(d); return d;
  }
  // (keys: none reach the game while it runs, Esc stops it; one held since before is let go of as it should be)
  const ate = new Set();
  addEventListener('keydown', e => { if (!T && !(panel && e.code === 'Escape')) return; ate.add(e.code); e.stopImmediatePropagation(); e.preventDefault(); if (e.code === 'Escape') { if (T) T.halt('stopped'); else shut(); } }, true);
  addEventListener('keyup', e => { if (ate.delete(e.code)) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  document.addEventListener('visibilitychange', () => { if (T && document.hidden) T.halt('the page went out of sight'); });
  addEventListener('blur', () => { if (T) T.halt('the window lost the focus'); });

  async function speed(say = t => root.qolSay && qolSay(t)) {
    if (T) { T.halt('stopped'); return; }
    shut(); const v = view, FX = root.stuntsFx; if (!rows || !v || !v.modern || !FX) return say('The speed test needs the HD view and this box');
    if (!v.raceView || glCanvas.hidden || OG_MODE || document.querySelector('dialog[open]')) return say('Speed test: first drive to a view worth testing, in the HD look');
    const sleep = ms => new Promise(r => setTimeout(r, ms)), ticks = () => v.rw(StuntsCode.SYM.state + 320), bag = Object.assign({}, FX), L = root.StuntsLight, W = root.StuntsWeather, was = running(), wasL = L && L.name, wasW = W && W.name, SU = root.StuntsSurprise, soft = W && W.STR;
    const gl = v.r.getContext(), chip = !!(v.prof && v.prof.gpu), at0 = clock(), pics = new Map(), by = {}; let waiting = null, leg = null, frozen = 0, stood = 0, held = '', text = null;
    const seen = () => [!!v.raceView, glCanvas.hidden, OG_MODE, root.stuntsStereo | 0, g8('game_replay_mode'), g8('cameramode'), g8('dashb_toggle')].join();   // (a gamepad's buttons still reach the game: another camera, or the race left)
    const own = Object.prototype.hasOwnProperty.call(v, 'render'), draw = v.render, setItem = Storage.prototype.setItem, dot = new Uint8Array(4);
    const t = T = { fid0: v.prof.fid + 1, why: null, halt(w) { if (!t.why) t.why = w; if (waiting) { const f = waiting; waiting = null; f(); } },
      tick(drew, js) {
        if (!drew) return; const p = t.pic; t.pic = null;
        if (frozen) { if (ticks() !== stood) t.halt('the race went on'); else if (seen() !== held) t.halt('the view changed'); else if (document.querySelector('dialog[open]')) t.halt('a menu was opened'); }
        if (p) { p.page = js - p.wait; if (leg) leg.pics.push(p); } if (waiting) { const f = waiting; waiting = null; f(); } },
      gpu(fid, cat, ms) { const p = pics.get(fid); if (!p) return; if (p.leg.i < 0 && ms != null) by[cat] = (by[cat] || 0) + ms; if (ms == null) p.lost = true; p.chip = p.lost ? NaN : (p.chip || 0) + ms; } };
    const next = async () => { await new Promise(r => { if (t.why) r(); else waiting = r; }); if (t.why) throw t; };
    let got = null;
    try {
      text = show('Speed test: waiting for the race to stand still', ['Stop', () => t.halt('stopped')]);
      // (it stands: the race's clock and its pictures both, for a good half second)
      if (root.qolLetGo) qolLetGo(); let pressed = !!g8('game_replay_mode'); const halt = () => { if (!pressed) { pressed = true; pressP(); } };
      if (clock() - (v.lastFrame || 0) < 450) halt(); let since = clock(); stood = ticks(); for (const a = since; clock() - Math.max(since, v.lastFrame || 0) < 600;) { await sleep(50); if (t.why) throw t; if (ticks() !== stood) { stood = ticks(); since = clock(); halt(); } if (clock() - a > 6000) { t.why = 'pause the race first (P)'; throw t; } }
      frozen = clock(); held = seen(); text.textContent = 'Speed test: getting ready'; root.perfLog.still = true; res.still = true;
      // (nothing of this kept from visit to visit: the settings pass through the game's own, and are never written down)
      Storage.prototype.setItem = function (k, x) { if (!/^stunts-(fx|res|fast)$/.test(k)) return setItem.call(this, k, x); };
      // (the view's time stands: rain, clouds and waves are drawn, and stay where they are. No clock on the chip: one dot of the
      // picture is asked back, which waits till all of it is drawn: the time to finish it, the page's work on it included)
      v.render = (_, keep) => {
        for (const l of [v.sun, v.nearSun, ...(v.carSuns || [])]) if (l) l.userData.shSig = null;
        const p = t.pic = { fid: v.prof.fid + 1, leg, chip: null, wait: 0, page: 0 }; if (leg) pics.set(p.fid, p);
        const a = clock(), ok = draw.call(v, frozen, keep), b = clock(); let c = b; if (!chip) { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot); c = clock(); }
        if (!chip) p.chip = c - a; p.wait = c - b; return ok;
      };
      // as it is now, said outright: what was held off by itself or drawn by lot stays as it is, until its turn comes
      const hasH = 'hour' in FX, hasW = 'weather' in FX, base = Object.assign({}, FX, { low: 0, shadows: was.shadows, refl: was.waterReflections, road: FX.road && low() < 1 }); if ('each' in FX) base.each = 'same'; if (hasH) base.hour = was.hour; if (hasW) base.weather = was.weather;
      const tries = [], not = [], add = (set, from, to, fx, more) => tries.push(Object.assign({ set, from, to, fx }, more));
      const choice = (k, list, now, there) => { if (k in FX || there) for (const x of list) if (x !== now) add(k, now, x, k in FX ? { [k]: x } : {}, { kind: 'choice' }); };
      for (const k in FX) if (typeof FX[k] === 'boolean') { if (NOT[k]) not.push([WORDS[k] || k, NOT[k]]); else add(k, base[k], !base[k], { [k]: !base[k] }, { kind: 'switch' }); }
      // (the smeared picture of what stands far off, on a road)
      if (v.hourCan()) { if (was.farOnRoad) add('far', true, false, {}, { kind: 'switch', soft: 0 }); }
      not.push(['race display', 'drawn only when it changes: its time in the drive is in the log']);
      add('half', 'as it is', 'half the dots', {}, { kind: 'choice' });
      { const off = {}; for (const x of tries) if (x.kind === 'switch' && x.from && x.set in FX) off[x.set] = false; if (hasH) off.hour = 'original'; if (hasW) off.weather = 'clear'; if (Object.keys(off).length > 1) add('all', 'as it is', 'all of these off', off, { kind: 'choice' }); }
      // (the hours and the weathers last: they can take whole seconds to switch, their shaders made again, and on a slow computer the first round may not get to its end)
      choice('hour', hasH || !L ? HOURS : Object.keys(L.HOURS), was.hour, L); choice('weather', hasW || !W ? WEATHERS : Object.keys(W.WX), was.weather, W);
      if (hasW && W && base.road && !has(/[?&]norefl\b/) && !was.roadReflections) add('weather', was.weather, 'rain', { weather: 'rain' }, { kind: 'choice', name: 'rain, its road without the far things', soft: 0 });
      let sized = false;
      const apply = x => {
        if (SU) SU.test = {}; if (W) W.STR = x && x.soft === 0 ? 0 : soft; Object.assign(FX, base, x && x.fx); v.applyFx();
        if (!hasH && L) { const h = x && x.set === 'hour' ? x.to : wasL; if (L.name !== h) L.set(h); } if (!hasW && W) { const w = x && x.set === 'weather' ? x.to : wasW; if (W.name !== w) W.set(w); }
        const s = !!x && (x.set === 'full' || x.set === 'half' || x.set === 'all' && 'full' in x.fx); if (s || sized) fit(); sized = s;
        if (x && x.set === 'half') v.resize(glCanvas.clientWidth, glCanvas.clientHeight, v.r.getPixelRatio() * Math.SQRT1_2, v.wide);
      };
      // (settled: at least so many pictures, no shader made and no picture out of the ordinary in the last few; four seconds at the most)
      let usual = 0, gap = 17;
      const settle = async least => { const a = clock(); let calm = 0, made = -1, before = 0; for (let i = 0; i < least || calm < 3; i++) { const b = clock(); await next(); const d = clock() - b, p = v.r.info.programs.length; calm = p === made && d < 2 * Math.max(usual, before) ? calm + 1 : 0; made = p; before = d; if (clock() - a > 4000) break; } };
      const many = () => gap > 60 ? 4 : 12;
      apply(null); await settle(12); { const a = clock(); for (let i = 0; i < 12; i++) await next(); usual = gap = (clock() - a) / 12; }
      const mirrors = () => Object.keys(t.seen || {}).some(k => /^mirror, water/.test(k)), wet = mirrors();
      // once through all of them: the shaders made, and what does not take hold here struck out
      const here = running(), k0 = tries.length; let done = 0, whole = k0 * 6;
      const tell = x => { text.textContent = `Speed test ${Math.min(99, Math.round(100 * done / whole))}%: ${x ? called(x) + (x.kind === 'switch' ? x.to ? ' on' : ' off' : '') : 'as it is now'}\nHands off for about a minute. Esc or Stop ends it, all as it was`; };
      const list = [];
      for (const x of tries) {
        tell(x); done++; try { apply(x); } catch (e) { console.error(e); not.push([called(x), 'does not work here']); apply(null); continue; } await settle(4); const s = SHOWS[x.set], r = running();
        if (s && r[s] === here[s]) { not.push([called(x), new RegExp('[?&](no)?' + x.set).test(Q) || (x.set === 'refl' || x.set === 'road') && has(/[?&](norefl|lite)\b/) ? 'held by the address' : 'changes nothing here']); continue; }
        if ((x.set === 'refl' || x.set === 'waves') && !wet && !mirrors()) x.note = 'no water in this view';
        if (x.kind === 'choice') x.ran = { hour: r.hour, weather: r.weather };
        list.push(x);
      }
      apply(null); await settle(8);
      // the rounds: as many as fit in the minute, two at least; there and back again, so what comes late in one comes early in the next
      const legs = [], run = async (i, ms) => { const x = list[i]; tell(x); apply(x); await settle(gap > 60 ? 3 : 6); const l = leg = { i, pics: [] }, a = clock(); legs.push(l); while (l.pics.length < many() || l.pics.length % 4 || clock() - a < ms) await next(); leg = null; done++; };
      let rounds = 0, short = false; const per = () => (list.length * 2) || 1, end = at0 + 60000, late = () => clock() > (rounds >= 2 ? end + 15000 : at0 + 150000); whole = done + 3 * per();
      const ms = Math.max(100, Math.min(500, (end - clock()) / (3 * per()) - 9 * gap));
      await run(-1, ms);
      for (; list.length && rounds < 6;) {
        const a = clock(); for (let j = 0; j < list.length; j++) { await run(rounds % 2 ? list.length - 1 - j : j, ms); await run(-1, ms); if (late() && j + 1 < list.length) { short = true; break; } }
        if (short) break; rounds++; const took = clock() - a; if (late() || rounds >= 2 && clock() + took > end + (rounds < 3 ? 15000 : 0)) break; whole = Math.max(whole, done + per());
      }
      text.textContent = 'Speed test: adding up'; for (let i = 0; i < 24; i++) await next();   // (the chip's last answers)
      const r = judge(legs.map(l => ({ i: l.i, chip: l.pics.map(p => p.chip), page: l.pics.map(p => p.page) })), list.length), f = x => x == null || x !== x ? null : +x.toFixed(3);
      const all = r.chip.all, now = legs.reduce((s, l) => s + (l.i < 0 ? l.pics.length : 0), 0);
      got = { clock: chip ? 'graphics chip' : 'none in this browser: time to finish a picture', still: { size: was.size, camera: was.camera, hour: was.hour, weather: was.weather }, base: here, chip: f(all), page: f(r.page.all), drift: [f(r.chip.first), f(r.chip.last)], wander: f(r.chip.floor), parts: chip ? Object.fromEntries(Object.entries(by).map(([k, x]) => [k, f(x / now)]).sort((a, b) => b[1] - a[1])) : null, rounds, short, pictures: legs.reduce((s, l) => s + l.pics.length, 0), seconds: +((clock() - at0) / 1000).toFixed(1), not,
        // (chip, page: a switch: what it costs on; a choice: how much more than now. share: of the picture with it on)
        table: list.map((x, i) => { const sw = x.kind === 'switch', s = sw && x.from ? -1 : 1, c = r.chip.tries[i], p = r.page.tries[i], w = all + (sw && !x.from && c ? c.by : 0);
          return { set: x.set, name: called(x), kind: x.kind, now: x.from, tried: x.to, chip: c ? f(s * c.by) : null, off: c ? f(c.off) : null, share: c && all ? f(s * c.by / w) : null, sure: sure(c), page: p ? f(s * p.by) : null, pageOff: p ? f(p.off) : null, pageSure: sure(p), note: x.note, ran: x.ran, each: c ? c.each.map(d => f(s * d)) : [] }; }).sort((a, b) => Math.abs(b.chip) - Math.abs(a.chip)) };
    } catch (e) { if (e !== t) { t.why = 'a fault: ' + noUrl(e && e.message); console.error(e); } }
    finally {   // (all as it was, whatever ended it)
      T = null; if (own) v.render = draw; else delete v.render; Storage.prototype.setItem = setItem; res.still = false; if (root.perfLog) root.perfLog.still = false;
      for (const k in FX) if (!(k in bag)) delete FX[k]; Object.assign(FX, bag); if (SU) SU.test = null; if (W) W.STR = soft; shut();
      try { if (!('hour' in FX) && L && L.name !== wasL) L.set(wasL); if (!('weather' in FX) && W && W.name !== wasW) W.set(wasW); v.applyFx();   // (in the settings, as they are: by applyFx, both at once: the hour set by itself took the last weather tried with it)
        if (frozen) fit(); hud.drawn = null; } catch (e) { console.error(e); }
    }
    if (!got) return say('Speed test ended: ' + (t.why || 'a fault') + '. All as it was');
    last = got; ev('speed test', got.seconds + ' s'); save();
    const w = x => x.kind === 'switch' ? x.name + (x.now ? ', on now' : ', off now: if on') : x.name + (x.set === 'hour' || x.set === 'weather' ? ' in place of ' + (x.now === 'original' ? 'ray tracing off' : x.now) : ''), sg = x => (x > 0 ? '+' : '') + x.toFixed(2);
    show(`Speed test done, the log is saved. All as it was; the race is paused.\n${chip ? 'On the graphics chip' : 'No clock on the graphics chip in this browser: time to finish'}, ms a picture: ${got.chip == null ? '-' : got.chip.toFixed(1)}\n` + got.table.filter(x => x.chip != null && x.sure !== 'too little to tell').slice(0, 8).map(x => '  ' + sg(x.chip).padStart(6) + '  ' + w(x)).join('\n'), ['Save it again', save], ['Close', shut]);
    return got;
  }
  // for the box (qol.js): its buttons (Close: a phone has no key for it)
  const buttons = (say, shut) => row(['Save log', () => { const s = save(); say(s === false ? 'Nothing logged yet' : 'Performance log saved: the last ' + s + ' seconds'); }], ['Speed test', () => speed(say)], ...(shut ? [['Close', shut]] : []));
  root.stuntsPerfLog = { on, save, data, recent, speed, buttons, judge, sure, get testing() { return !!T; } };
})(window);
