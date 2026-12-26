// The performance log (issue 37): what happened to every picture of the last minute, as a file to send. Kept only while the
// performance box shows (?perf, the key left of 1), saved with Shift and that key; tools/perflog.mjs reads it. A rate alone
// hides what the eye sees: 120 a second counts the screen's refreshes, not the pictures drawn, nor whether what they show moves on
// evenly. So for each refresh: was a picture drawn, how long the processor and each part of the graphics chip's work took, how far
// the view's own clock and the camera moved on, what the game had delivered; and what else happened then (the picture's size
// changed, a shader made, a long task). Nothing about the player: the computer's graphics chip, browser and screen, and the game's settings.
'use strict';
(function (root) {
  const COLS = ['t', 'start', 'drew', 'js', 'view', 'gf', 'arrived', 'clock', 'ease', 'period', 'late', 'x', 'y', 'z', 'yaw', 'pitch', 'px', 'turn', 'calls', 'tris', 'heap', 'slept', 'fid'];
  const C = COLS.length, N = 120 * 75, iOf = Object.fromEntries(COLS.map((c, i) => [c, i]));
  let rows = null, n = 0, gpu = null, events = [], was = {}, obs = null;
  const ev = (what, more) => { events.push([+performance.now().toFixed(1), what, more == null ? '' : more]); if (events.length > 600) events.shift(); };
  // one refresh of the screen (main.js frame): t its time, drew whether a picture was drawn, js the page's own time on it
  function tick(t, drew, js) {
    if (!rows) return;
    const o = (n % N) * C, v = view, r = v && v.r, e = v && v.cam && v.cam.matrixWorld.elements, c = v && v.camPos, put = (k, x) => { rows[o + iOf[k]] = x == null ? NaN : x; };
    for (let i = 0; i < C; i++) rows[o + i] = NaN;
    put('t', t); put('start', performance.now() - t - (js || 0)); put('drew', drew ? (v && v.raceView && !OG_MODE ? 2 : 1) : 0); put('px', glCanvas.width * glCanvas.height); put('slept', k[1037]);
    if (drew) {
      put('js', js); put('view', v && v.prof ? v.prof.last : NaN); put('fid', v && v.prof ? v.prof.fid : NaN);
      const h = v && v.hist && v.hist[v.hist.length - 1];
      if (h) { put('gf', h.gf); put('arrived', h.arr); }
      put('clock', v && v.playT); put('ease', v && v.easeA); put('period', v && v.period); put('late', v && v.late);
      if (c && e) { put('x', c.x); put('y', c.y); put('z', c.z); put('yaw', Math.atan2(-e[8], -e[10])); put('pitch', Math.asin(Math.max(-1, Math.min(1, -e[9])))); }
      put('turn', v && v.shTurn);
      if (r) {
        put('calls', r.info.render.calls); put('tris', r.info.render.triangles);
        const now = { size: glCanvas.width + 'x' + glCanvas.height, shaders: r.info.programs.length, geometries: r.info.memory.geometries, textures: r.info.memory.textures, res: +res.k.toFixed(3), everyRefresh: !!v.everyRefresh, low: window.stuntsFx ? stuntsFx.low : 0, cam: v.cur && v.cur.mode, race: !!v.raceView, og: OG_MODE };
        for (const q in now) if (was[q] !== undefined && was[q] !== now[q]) ev(q, was[q] + ' > ' + now[q]); was = now;
      }
      if (performance.memory) put('heap', performance.memory.usedJSHeapSize / 1048576);
    }
    n++;
  }
  // a part of a picture's time on the graphics chip, when its clock answers (hires-view.js profInit): some pictures later
  function gpuTime(fid, cat, ms, wait) { if (!gpu) return; let g = gpu.get(fid); if (!g) { gpu.set(fid, g = {}); if (gpu.size > N) gpu.delete(gpu.keys().next().value); } g[cat] = +((g[cat] || 0) + ms).toFixed(3); g.wait = +wait.toFixed(1); }
  function on(yes) {
    if (yes === !!rows) return;
    rows = yes ? new Float64Array(N * C) : null; gpu = yes ? new Map() : null; n = 0; events = []; was = {};
    root.perfLog = yes ? { tick, gpuTime } : null;
    if (obs) { obs.disconnect(); obs = null; }
    if (yes) try { obs = new PerformanceObserver(l => { for (const x of l.getEntries()) ev('long task', Math.round(x.duration) + ' ms from ' + x.startTime.toFixed(0)); }); obs.observe({ entryTypes: ['longtask'] }); } catch (_) {}
  }
  addEventListener('resize', () => { if (rows) ev('window', innerWidth + 'x' + innerHeight); });
  document.addEventListener('fullscreenchange', () => { if (rows) ev('fullscreen', !!document.fullscreenElement); });
  function data() {
    const gl = view.r.getContext(), di = gl.getExtension('WEBGL_debug_renderer_info'), m = Math.min(n, N), out = [];
    for (let i = n - m; i < n; i++) { const o = (i % N) * C, a = []; for (let j = 0; j < C; j++) { const x = rows[o + j]; a.push(x !== x ? null : +x.toFixed(j === iOf.yaw || j === iOf.pitch || j === iOf.ease ? 5 : 2)); } out.push(a); }
    const first = m ? out[0][iOf.fid] || 0 : 0, G = {}; for (const [f, g] of gpu) if (f >= first) G[f] = g;
    return { log: 'stunts-perf', v: 1, saved: new Date().toISOString(), at: +performance.now().toFixed(1),
      version: (root.StuntsSetup && StuntsSetup.version || '') + ' ' + root.stuntsBuild, game: StuntsCode.VER ? StuntsCode.VER.name : 'Stunts 1.1', address: location.search,
      browser: navigator.userAgent, app: !!root.stuntsHost, cores: navigator.hardwareConcurrency, memoryGB: navigator.deviceMemory,
      gpu: di ? gl.getParameter(di.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), samples: gl.getParameter(gl.SAMPLES), gpuClock: !!(view.prof && view.prof.gpu),
      screen: [screen.width, screen.height], window: [innerWidth, innerHeight], pixelRatio: devicePixelRatio, fullscreen: !!document.fullscreenElement, refreshMs: +res.disp.toFixed(3),
      picture: [glCanvas.width, glCanvas.height], display: [document.getElementById('hud').width, document.getElementById('hud').height], res: { kmax: res.kmax, k: res.k, kmin: res.kmin, hold: res.hold, fast: res.fast }, effects: root.stuntsFx, stereo: root.stuntsStereo | 0,
      cols: COLS, rows: out, graphics: G, events };
  }
  function save() {
    if (!rows || !n) return false;
    const b = new Blob([JSON.stringify(data())], { type: 'application/json' }), d = new Date(), z = x => String(x).padStart(2, '0'), a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = `stunts-perf-${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return Math.round((rows[((n - 1) % N) * C] - rows[(Math.max(0, n - N) % N) * C]) / 1000);
  }
  // for the box, over the last second or so: pictures drawn, and the share of them that moved on by more or less than their time
  function recent(ms = 1000) {
    if (!rows || !n) return null;
    let pics = 0, bad = 0, seen = 0, late = null; const end = rows[((n - 1) % N) * C];
    for (let i = n - 1; i >= Math.max(0, n - N); i--) { const o = (i % N) * C, t = rows[o]; if (end - t > ms) break; if (!rows[o + iOf.drew]) continue; pics++;
      const c = rows[o + iOf.clock]; if (late && c === c && rows[o + iOf.drew] === 2) { seen++; const dt = late[0] - t, dc = late[1] - c; if (Math.abs(dc - dt) > 4) bad++; } late = [t, c]; }
    return { pics: pics * 1000 / ms, uneven: seen ? bad / seen : 0 };
  }
  root.stuntsPerfLog = { on, save, data, recent };
})(window);
