// Comforts around the original game, all on the page (the game itself is untouched):
//   R              restart the race at once (the Replay Menu's "Re-Start Driving", no menus shown)
//   Q (hold)       rewind the race, a second at a time (the Replay Menu's wind back and "Continue Driving")
//   Backspace      from the replay's panel (Esc) back to driving, where the race stopped (the Replay Menu's "Continue Driving"); B on a pad
//   M              steering by the mouse, as in the original, and with M again back to the keys (there Ctrl+K)
//   Alt+Enter, F   fullscreen (F: not while typing a name)
//   F9 / F7 / F8   mute, volume down / up (remembered)
//   F6             your files (saved replays and tracks): download them (on a phone: Files, on the Options screen); drop .TRK / .RPL
//                  files on the page
//   gamepad        stick or d-pad steers (partly, by how far), RT/A accelerate, LT/B brake, RB/LB gear
//                  up/down, X camera, Y rewind, Start menu, Back restart, d-pad up HD, down dashboard, a stick pressed in: the
//                  ghost, the Effects menu (fx.js): all of them in UI.dev.PAD, ui.js; in menus: d-pad, A, B; Y on the track menu: Share; where the game asks for a name a small keyboard
//                  comes up on the screen: A types, X takes a letter away, Menu is Enter, Y puts it away and back
//   touch          on a phone or tablet: buttons over the race (steer, gas, brake, gears, camera, rewind, restart,
//                  menu, HD); menus and the replay are tapped; where the game asks for a name (a high score, saving or
//                  loading a replay or track) a Keyboard button brings up the phone's own keyboard
//   switching away pauses a race (and lets go of held keys); speed and gear show while racing without the
//   dashboard
// Uses the page's globals: mem, k, SCAN, view, StuntsCode, saved, inbox, startAudio, and the drawing kit StuntsUI (ui.js).
'use strict';
(function () {
  const D = StuntsCode.DSEG << 4, S = StuntsCode.SYM, PS = S.state + 0x152;   // state.playerstate
  const VO = StuntsOff(StuntsCode), cs = VO.cs, ED_SIDE = VO.bp('load_tracks_menu_shapes', -0x34), ED_LINE = VO.bp('load_tracks_menu_shapes', -0x17F);   // (issue 10: where another version has a field of the car's state; hires-capture.js. And the track editor's own: whether the keys are beside its map, and on which line there)
  const r8 = o => mem[D + (o & 0xFFFF)], r16 = o => r8(o) | (r8(o + 1) << 8);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const store = (key, v) => { try { localStorage.setItem(key, v); return true; } catch (_) { return false; } };
  const load = key => { try { return localStorage.getItem(key); } catch (_) { return null; } };

  // ---- keys into the game, as the keyboard sends them
  const ASCII = { Enter: 13, Escape: 27, Backspace: 8, Space: 32, NumpadAdd: 43, NumpadSubtract: 45 };
  const held = new Set();
  let touched = false;   // (what was last used was a finger: see the Restart question below)
  function send(code, down) {
    const sc = SCAN[code];
    if (sc == null) return;
    const ascii = /^Key[A-Z]$/.test(code) ? code.charCodeAt(3) + 32 : ASCII[code] || 0;
    const wr = Atomics.load(k, 0);
    k[2 + wr] = (sc & 0xFFFF) | (down ? 1 << 16 : 0) | ((down ? ascii : 0) << 17);
    Atomics.store(k, 0, (wr + 1) & 1023);
  }
  const tap = async (code, ms = 80) => { send(code, true); await sleep(ms); send(code, false); };
  const racing = () => (view ? view.raceView && performance.now() - (view.lastFrame || 0) < 400 : !!window.stuntsRun && !window.stuntsPaused) && r8(S.game_replay_mode) === 0;   // (no view: a browser without 3D graphics, the 1990 picture alone)
  // (the same, through a hitch too: R, Q and a gamepad's buttons pressed while the picture stood were lost, or went to the game as a menu's)
  const driving = () => racing() || !!window.stuntsRun && !window.stuntsPaused && view && view.raceView && performance.now() - (view.lastFrame || 0) < 4000 && r8(S.game_replay_mode) === 0;

  // ---- messages on screen for a moment, at the top in the middle: a small framed display (ui.js), as the race's own are
  const UI = StuntsUI, coarse = matchMedia('(pointer: coarse)');
  const fingers = () => coarse.matches || !!(window.qolTouch && qolTouch.used());
  // (where something w by h px goes there: beside a phone's buttons along the top where it fits between them, else below them and the track's name)
  function atTop(el, w, h, y = 12) {
    const T = window.qolTouch, x = Math.round((innerWidth - w) / 2); let safe = 'env(safe-area-inset-top)';
    if (T && T.top && y < T.top) { const [a, b] = [...T.root.querySelectorAll('.top div')].map(e => e.getBoundingClientRect()); if (x < a.right + 4 || x + w > b.left - 4 || b.top > a.top) { const u = StuntsRace.px(); y = T.top + 6 + (x + w > innerWidth - 95 * u - 12 ? 22 * u : 0); safe = '0px'; } }
    el.style.left = Math.max(0, x) + 'px'; el.style.top = `max(${Math.round(y)}px, ${safe})`;
  }
  const osdS = UI.sign(), osd = osdS.el;
  Object.assign(osd.style, { position: 'fixed', opacity: 0, transition: 'opacity .25s', zIndex: 10 }); document.body.appendChild(osd);
  let osdT = 0;
  const say = window.qolSay = (t, ms) => {
    clearTimeout(osdT); t = UI.plain(t); if (!UI.ready() || document.getElementById('loading')) { osdT = setTimeout(() => say(t, ms), 250); return; }   // (before the game has sent its letters, or behind the loading screen)
    // (what it is set to now, at the end: yellow, as on the race's keys)
    const u = StuntsRace.px(), sl = UI.slim(), ls = UI.lines(t, Math.min(300, Math.floor((innerWidth - 24) / u) - 14), sl), m = ls.length === 1 && /^(.*\S) (on|off|\d+%)$/i.exec(t);
    osdS.show(m ? [[[m[1], UI.COL.teal], [m[2], UI.COL.yellow]]] : ls, u); osd.setAttribute('aria-label', t);
    atTop(osd, osdS.w * u, osdS.h * u, perfOn ? perf.getBoundingClientRect().bottom + 8 : 12);
    osd.style.opacity = 1; osdT = setTimeout(() => { osd.style.opacity = 0; }, ms || Math.max(1600, t.length * 45));   // (a long one: long enough to read)
  };

  // ---- a question over the game, in a box of the same kind; answered by a finger, the mouse or the keys: Y for yes, or Enter with that button marked (Tab); N, Esc or Enter for no
  const ask = (() => {
    const box = document.createElement('div'); box.id = 'rsask'; const css = document.createElement('style');
    css.textContent = `
      #rsask { position: fixed; inset: 0; z-index: 12; display: none; place-items: center; background: rgba(0, 0, 0, .35); touch-action: none; cursor: default; }
      #rsask.on { display: grid; }
      #rsask > div { position: relative; }`;
    document.head.appendChild(css);
    const art = UI.sheet(), no = UI.button('Cancel'), p = document.createElement('div'); let yes = null, then = null, words = null;
    p.append(art.cv, no.el); box.appendChild(p); document.body.appendChild(box); box.setAttribute('role', 'alertdialog');
    const api = { get up() { return !!then; }, get onYes() { return !!yes && document.activeElement === yes.el; }, put(title, text, word) { return new Promise(res => { if (then) api.answer(false); if (!UI.ready()) return res(null); then = res; words = [title, text, word]; paint(); box.classList.add('on'); }); },   // (null: no letters to ask with)
      answer(v) { const f = then; then = null; box.classList.remove('on'); if (f) f(v); } };
    function paint() {
      const [title, text, word] = words, sl = UI.slim(), W = 176, u = Math.min(StuntsRace.px(), (innerWidth - 12) / W), h = Math.max(18, coarse.matches ? Math.ceil(40 / u) : 0), ls = UI.lines(text, W - 25, sl), lh = ls.length * 10 + 5, y = 27 + lh, w = (W - 20) >> 1;
      if (yes) yes.el.remove(); yes = UI.button(word, { green: true }); p.appendChild(yes.el); box.setAttribute('aria-label', title + ' ' + text);
      art.size(W, y + h + 7, u); art.panel(0, 0, W, y + h + 7); art.title({ x: 7, y: 6, w: W - 14, h: 13 }, title); art.display({ x: 7, y: 23, w: W - 14, h: lh }); ls.forEach((l, i) => art.text(l, 12, 26 + i * 10, UI.COL.yellow, sl));
      no.at(w, h, u, 7, y); yes.at(w, h, u, W - 7 - w, y); yes.el.addEventListener('click', () => api.answer(true));
    }
    no.el.addEventListener('click', () => api.answer(false));
    addEventListener('resize', () => { if (then) paint(); });
    for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'click']) box.addEventListener(ev, e => e.stopPropagation());   // (not the game's mouse)
    return api;
  })();

  // ---- how it runs (the key left of 1: ^ or `): frames a second on the display, the slowest frame, the game's own frames
  // a second (20 in a race, as in 1990) and the 3D view's size; kept on or off from visit to visit. At the top in the middle:
  // clear of a phone's rounded corners and notch, and of the touch buttons and the track's name on the right
  // (drawn with the page's kit, twice a second and only the lines that changed: it measures speed, and must take none)
  const perf = document.createElement('div'), perfS = UI.sign(), perfB = window.stuntsPerfLog && stuntsPerfLog.buttons(t => say(t), () => perfShow(false));   // (and its buttons, for a phone, or the mouse: the log saved, the speed test: perflog.js)
  perf.style.cssText = 'position:fixed;pointer-events:none;z-index:10;display:none'; perf.append(perfS.el); if (perfB) perf.append(perfB);
  document.body.appendChild(perf);
  let perfAt = '';
  // (on the track screen its name is there: at the left then, under the plate with HD mode and Effects, or level with the name's foot where there is none)
  function besideTrack(u) {
    const g = document.getElementById('gl').getBoundingClientRect(), k = [...document.querySelectorAll('#hudkeys [data-code]')].map(e => e.getBoundingClientRect()), p = window.qolTouch && qolTouch.used() ? 0 : u;   // (the lines' places: a mouse's plate goes 4 and 5 dots past them)
    const x = k.length ? Math.min(...k.map(r => r.left)) - 4 * p : g.height * .032; return [Math.round(x), Math.round(k.length ? Math.max(...k.map(r => r.bottom)) + 5 * p + g.height * .032 : g.top + g.height * .1)];
  }
  function perfDraw(rows) {   // (rows: [name, value, more]; a long value on lines of its own, below one another)
    if (!UI.ready()) return; const u = StuntsRace.px(), W = Math.min(fingers() ? 190 : 210, Math.floor((innerWidth - 12) / u)), { tealDim: DIM, teal, yellow } = UI.COL, sl = UI.slim(), out = [];
    for (const [a, v, more] of rows) { const m = more ? UI.lines(more, W - 58, sl) : [], one = v && m.length === 1 && UI.long(v + ' ' + more, sl) < W - 60; out.push([[a, DIM], ...(v ? [[v, yellow, 44]] : []), ...(one || !v && m.length ? [[m[0], teal, ...(v ? [] : [44])]] : [])]); for (const l of m.slice(one || !v ? 1 : 0)) out.push([[l, teal, 44]]); }
    if (!fingers()) out.push([['With Shift this key saves, with Alt it tests', DIM]]);
    perfS.show(out, u, W); const T = window.qolTouch, at = typeof view !== 'undefined' && view && view.previewView ? besideTrack(u) : null, k = [u, W, innerWidth, innerHeight, T && T.top, at].join(); if (k !== perfAt) { perfAt = k; if (perfB) perfB.fit(); if (at) { perf.style.left = `max(${at[0]}px, env(safe-area-inset-left))`; perf.style.top = at[1] + 'px'; } else atTop(perf, W * u, 0, 8); }
  }
  let perfOn = false;
  const perfShow = on => {
    if (on === perfOn) return; perfOn = on; perf.style.display = on ? 'block' : 'none'; if (on) perfDraw([['Pictures', '...']]); store('stunts-perf', on ? '1' : '0');
    if (typeof view !== 'undefined' && view && view.profInit && view.modern) view.profInit().on = on;
    if (window.stuntsPerfLog && typeof view !== 'undefined' && view) stuntsPerfLog.on(on);   // (every picture kept, to send: perflog.js)
    if (!on) return;
    const I = typeof sceneI !== 'undefined' ? sceneI : null, gl = document.getElementById('gl');
    let n = 0, worst = 0, last = performance.now(), t0 = last, g0 = I ? Atomics.load(I, 1) : 0;
    const tick = now => {
      if (!perfOn) return;
      n++; worst = Math.max(worst, now - last); last = now;
      if (now - t0 >= 500) {
        const g = I ? Atomics.load(I, 1) : 0, dt = (now - t0) / 1000;
        // (and where a frame's time goes, hires-view.js profInit: the graphics chip's time on each part, the processor's on the 3D view)
        const ps = typeof view !== 'undefined' && view && view.prof && view.prof.stats;
        // (the pictures drawn, not the screen's refreshes, which read 120 however it looked; and how many of them moved on unevenly)
        const rc = window.stuntsPerfLog && stuntsPerfLog.recent();
        perfDraw([
          ['Pictures', `${Math.round(rc ? rc.pics : n / dt)} a second`, rc ? `screen ${Math.round(n / dt)} Hz` : ''],
          ['Slowest', worst.toFixed(1) + ' ms', rc && rc.uneven >= 0.01 ? `${Math.round(rc.uneven * 100)}% uneven` : ''],
          ['Size', gl && !gl.hidden && gl.width ? `${gl.width} x ${gl.height}` : '', I ? `game ${Math.round((g - g0) / dt)}/s` : ''],
          ...(ps ? [ps.gpu ? ['Chip', ps.gpuAll.toFixed(1) + ' ms', (fingers() ? 'overlapping: ' : 'in parts that overlap: ') + ps.gpu.filter(x => x[1] >= 0.05).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ')] : ['Chip', '', 'no clock in this browser'], ['Page', ps.cpu.toFixed(1) + ' ms', 'for the 3D view']] : [])]);
        n = 0; worst = 0; t0 = now; g0 = g;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  try { if (localStorage.getItem('stunts-perf') === '1') perfShow(true); } catch (_) {}
  if (/[?&]perf\b/.test(location.search)) perfShow(true);   // (?perf: shown from the start, for a phone with no key for it)

  // ---- the game open in two tabs at once: both say so (each keeps its own copy of your files while it runs, so the
  // tab that saves last wins: a track, replay or high score saved in the other can be lost)
  try {
    const ch = new BroadcastChannel('stunts-recomp'); let warned = false;
    ch.onmessage = e => {
      if (e.data === 'hello') ch.postMessage('here');
      if ((e.data === 'hello' || e.data === 'here') && !warned) {
        warned = true; say('Stunts HD is open in another tab too: close one, or saves in one may overwrite the other', 7000);
      }
    };
    ch.postMessage('hello');
  } catch (_) {}

  // ---- your camera (C, F1-F4) kept from race to race and across visits: the game starts each race in the chase camera,
  // so for its first moment the one you last chose is put back; after that, the one you choose is remembered
  {
    let on = false, lastF = 0, applyUntil = 0;
    // (a camera key pressed in that moment: the player's choice wins at once, it is not put back)
    addEventListener('keydown', e => {
      if (!/^(KeyC|F[1-4])$/.test(e.code)) return; applyUntil = 0;
      if (view && view.raceView && r8(S.game_replay_mode) === 1 && r8(S.byte_4393C)) setTimeout(() => { const c = e.code === 'KeyC' ? r8(S.cameramode) : e.code[1] - 1; if (c < 4) store('stunts-cam', String(c)); }, 150);   // (in the original look's drive out of the truck: kept for the line)
    }, true);
    setInterval(() => {
      if (!racing()) { on = false; return; }
      const f = r16(S.state + 320), now = performance.now();
      if (!f) rw.secs = 0;   // (on the line: a new race, or one started again from the Replay Menu)
      if (!on || f < lastF - 5) { on = true; applyUntil = now + 1200; }   // (a new race, or one started again)
      lastF = f;
      const cur = r8(S.cameramode), want = parseInt(load('stunts-cam'), 10);
      if (now < applyUntil) { if (want >= 0 && want < 4 && cur !== want) mem[D + S.cameramode] = want; }
      else if (cur !== want && cur < 4) store('stunts-cam', String(cur));
    }, 50);
  }

  // ---- restart, at once: the worker is told (its results routine then answers "Re-Start Driving" unseen, see worker.js),
  // and Esc ends the race as the game's own Esc does (twice: the panel, then out of it)
  let restarting = false;
  async function restart() {
    if (restarting || !driving() || !IB) return;
    restarting = true; rw.secs = 0; const was = window.stuntsRestarted || 0, through = () => (window.stuntsRestarted || 0) !== was, till = async (ms, f) => { for (const t = performance.now(); performance.now() - t < ms && !f();) await sleep(10); return f(); };
    try {
      queue.push({ name: 'RESTART', data: 'restart' }); pump();
      while (queue.length || sending || Atomics.load(IB, 0) !== Atomics.load(IB, 1)) await sleep(10);
      // (the first Esc pauses into the replay panel; the second leaves it for the results routine, as soon as the game is there)
      await tap('Escape', 40); await till(1000, () => r8(S.game_replay_mode) !== 0); await sleep(30);
      // (a slow or busy computer's game may not be looking yet: the key again, till the worker says it went through, or the race stood in the panel)
      for (let n = 0; n < 8 && !through() && window.stuntsRun; n++) { await tap('Escape', 40); await till(900, through); }
      await sleep(300);
    } finally { restarting = false; }
  }

  // ---- from the replay's panel back to driving, at once: the worker is told, Esc asks the game for its Replay Menu, and that answers
  // "Continue Driving" unseen (worker.js). panel: it stands there, and nothing else of the game's or the page's is up
  const panel = () => !!IB && !!view && !!view.raceView && !!window.stuntsRun && !restarting && r8(S.game_replay_mode) === 2 && !window.stuntsPaused && !window.stuntsBox && !window.stuntsFilebox && !typing() && !document.querySelector('dialog[open]');
  let going2 = false, fromB = false;
  async function driveOn() {
    if (going2 || !panel()) return; going2 = true;
    try { queue.push({ name: 'DRIVE', data: 'drive' }); pump(); while (queue.length || sending || Atomics.load(IB, 0) !== Atomics.load(IB, 1)) await sleep(10); await tap('Escape', 40); await sleep(300); } finally { going2 = false; }
  }

  // ---- steering by the mouse (M) or the keys: the original turns the one on with M, the other with Ctrl+K, and said so in a box that is gone at
  // once. M again is Ctrl+K here, and what steers is told whenever it changes in a race, whichever key did it
  const byMouse = () => S.byte_3B8F2 != null && r8(S.byte_3B8F2) === 1;
  async function keysSteer() { send('ControlLeft', true); send('KeyK', true); await sleep(60); send('KeyK', false); send('ControlLeft', false); }
  { let was = null; setInterval(() => { const on = view && view.raceView && window.stuntsRun ? byMouse() : null; if (on !== null && was !== null && on !== was) say(on ? 'Mouse steering on, M again for the keys' : 'Mouse steering off'); was = on; }, 100); }

  // ---- rewind (Q, held): the race back a second a press, on while held; the worker winds it back the game's own way
  // (see worker.js). The seconds rewound show in the race display (racehud.js: "(Q) Rewound") until the race is left or
  // started again
  const rw = window.qolRewind = { secs: 0, get held() { return !!rwHeld; } };
  let rwHeld = 0;
  // (none with the wheel's 1:1 steering on, lgffb.js: the race wound back plays on from the recorded keys, which never
  // steered it)
  const noRewind = () => !!(window.stuntsWheel && stuntsWheel.noRewind);
  const rewindOnce = () => {
    if (!driving() || !IB || !r16(S.state + 320) || noRewind()) return;   // (not on the line, before the clock runs: nothing to wind back)
    queue.push({ name: 'REWIND', data: 'rewind' }); pump();
    rw.secs++;
  };
  const rewindStop = () => { clearInterval(rwHeld); rwHeld = 0; };
  addEventListener('blur', rewindStop);
  setInterval(() => { if (!view || !view.raceView) rw.secs = 0; }, 500);

  // ---- sound: volume 0..1 (the synthesiser's 0..0.5), muted
  let vol = +(load('stunts-vol') || 0.45), muted = load('stunts-mute') === '1', opl = null;
  const applyVol = () => { if (opl) opl.port.postMessage({ vol: muted ? 0 : vol * 0.5 }); };
  window.qolAudio = node => { opl = node; if (!/[?&]vol=/.test(location.search)) applyVol(); };

  // ---- files: yours (localStorage 'stunts:NAME'), dropped ones added to the running game through the inbox
  const IB = inbox ? new Int32Array(inbox, 0, 4) : null, IU = inbox ? new Uint8Array(inbox) : null;
  const queue = [];
  let sending = false;
  async function pump() {
    if (sending || !IB) return;
    sending = true;
    while (queue.length) {
      const { name, data } = queue.shift();
      while (Atomics.load(IB, 0) !== Atomics.load(IB, 1)) await sleep(20);   // (the worker has taken the last one: one file at a time)
      IU.fill(0, 16, 32); for (let i = 0; i < name.length; i++) IU[16 + i] = name.charCodeAt(i);
      if (data === 'restart') IB[2] = -3; else if (data === 'rewind') IB[2] = -4; else if (data === 'pick') IB[2] = -2; else if (data === 'tracks') IB[2] = -7; else if (data === 'drive') IB[2] = -8; else if (data && data.show) { IU.set(data.show, 32); IB[2] = -5; } else if (data) { IU.set(data, 32); IB[2] = data.length; } else IB[2] = -1;   // (-1: the file is deleted; -2: the track menu takes this track next; -5: shows this one, no file)
      Atomics.add(IB, 0, 1);
    }
    sending = false;
  }
  function dosName(n) {
    const m = /^(.*?)(\.[^.]*)?$/.exec(n.toUpperCase()), ext = (m[2] || '').slice(0, 4);
    return m[1].replace(/[^A-Z0-9_\-]/g, '').slice(0, 8) + ext;
  }
  // a track file as the game's own are: 30 x 30 pieces, a scenery number 0-4, 30 x 30 terrain types 0-18, a 0 at the end
  // (the last byte is padding, not checked: tracks with any value there load in the game, ZakStunts' ZCT211 has 152)
  // (pieces: the game's list of them ends at 0xD6, a number past it reads other memory and stops the game; 0xFD to 0xFF are a large piece's other squares)
  const TRK = 1802, validTrk = d => d.length === TRK && d[900] <= 4 && !d.subarray(0, 900).some(e => e > 0xD6 && e < 0xFD) && !d.subarray(901, TRK - 1).some(t => t > 0x12);
  // (a replay: a header, 26 bytes in the versions of 1991 and 24 in those of 1990, which can't play each other's, its last number how many moves were recorded; the track; the moves)
  const RPL = () => StuntsCode.STRUCTS.GAMEINFO.size;
  const validRpl = d => [RPL()].some(h => { const n = h + TRK + (d[h - 2] | d[h - 1] << 8); return d.length >= n && validTrk(d.subarray(h, h + TRK)); });
  // (the picture behind a track's scenery is not in every copy: the Stunts 1.0 download has no Alpine, and the game stops at it)
  const SCENERY = ['DESERT', 'TROPICAL', 'ALPINE', 'CITY', 'COUNTRY'], noScenery = d => window.stockNames && stockNames.size && !['PVS', 'VSH', 'XVS', 'PES', 'ESH'].some(x => stockNames.has(SCENERY[d[900]] + '.' + x)) ? SCENERY[d[900]][0] + SCENERY[d[900]].slice(1).toLowerCase() : '';
  const exists = name => load('stunts:' + name) != null || !!saved[name] || !!(window.stockNames && stockNames.has(name));
  function forget(name) { try { localStorage.removeItem('stunts:' + name); } catch (_) {} delete saved[name]; queue.push({ name, data: null }); }
  // adds files to the game (and this browser): { added, bad, full, taken }. A name already in use is replaced only when
  // replace() agrees; a new track's name loses the high scores kept under it (another track's times)
  // (the cars a replay is driven in, its own at byte 0 and an opponent's at 7 when byte 6 names one: a car your copy doesn't have
  // stops the 1990 game at "Please Check Disk" for good. Its name, or '')
  function noCar(d) {
    if (!window.stockNames || !stockNames.size) return '';
    for (const at of d[6] ? [0, 7] : [0]) { const c = String.fromCharCode(...d.subarray(at, at + 4)).toUpperCase(); if (/^[A-Z0-9_$~!#%&'(){}^@`\-]{1,4}$/.test(c) && ![...stockNames].some(n => n.startsWith('CAR' + c + '.'))) return c; }
    return '';
  }
  async function addFiles(list, replace = async names => { held.forEach(c => send(c, false)); held.clear(); const q = 'You already have ' + names.join(', ') + '. The new one takes its place.', a = await ask.put('Replace?', q, 'Replace'); return a == null ? confirm(q) : a; }, quiet = false) {
    const items = [], bad = [], bare = [], carless = [], here = new Set();
    for (const f of list) {
      if (!/\.(trk|rpl)$/i.test(f.name) || f.size > 200000) { bad.push(f.name); continue; }
      let name = dosName(f.name); const data = new Uint8Array(await f.arrayBuffer()), trk = /trk$/i.test(f.name);
      if (trk ? !validTrk(data) : !validRpl(data)) { bad.push(f.name); continue; }
      const no = noScenery(trk ? data : data.subarray(RPL(), RPL() + TRK)); if (no) { bare.push(no); continue; }
      if (!trk) { const car = noCar(data); if (car) { carless.push(car); continue; } }
      // (a name with no letter DOS knows: the first free number; one that another file of this lot has already, shortened: a number at its end)
      const x = trk ? '.TRK' : '.RPL', free = (b, i) => { for (; ; i++) { const n = b.slice(0, 8 - String(i).length) + i + x; if (!here.has(n) && !exists(n)) return n; } };
      if (!/^[A-Z0-9_\-]{1,8}\.(TRK|RPL)$/.test(name)) name = free(trk ? 'TRACK' : 'REPLAY', 1);
      if (here.has(name)) name = free(name.slice(0, -4), 2);
      here.add(name);
      items.push({ name, data });
    }
    const taken = items.filter(i => exists(i.name)).map(i => i.name);
    const go = taken.length ? await replace(taken) : true;
    const added = [], full = [], kept = store('stunts-room', '1');   // (nothing can be kept at all: site data blocked. The files are still there until the page closes)
    try { localStorage.removeItem('stunts-room'); } catch (_) {}
    for (const { name, data } of items) {
      if (!go && taken.includes(name)) continue;
      let s = ''; for (const b of data) s += String.fromCharCode(b);
      const b64 = btoa(s), old = load('stunts:' + name), stock = window.stuntsBoot && stuntsBoot.files && stuntsBoot.files[name], same = old != null ? old === b64 : !!stock && stock.length === data.length && stock.every((v, i) => v === data[i]);
      if (same) { added.push(name); continue; }   // (the very same file again: its best times stay)
      if (!store('stunts:' + name, b64) && kept) { full.push(name); continue; }
      saved[name] = data; queue.push({ name, data }); added.push(name);
      if (name.endsWith('.TRK')) {
        // (a stock track's name: its own table of times would show again, so an empty one stands in, as the editor
        // writes on saving a track: 7 records of 40 dots, 2 zeros, '../....', a zero, time 0xFFFF)
        const h = name.replace(/TRK$/, 'HIG');
        if (window.stockNames && stockNames.has(h)) {
          const rec = [...'.'.repeat(40)].map(c => c.charCodeAt(0)).concat([0, 0], [...'../....'].map(c => c.charCodeAt(0)), [0, 0xFF, 0xFF]);
          const e = new Uint8Array(364); for (let i = 0; i < 7; i++) e.set(rec, i * 52); let t = ''; for (const b of e) t += String.fromCharCode(b); store('stunts:' + h, btoa(t)); saved[h] = e; queue.push({ name: h, data: e }); }
        else if (load('stunts:' + h) != null || saved[h]) forget(h);
      }
    }
    pump();
    if (!quiet) say(full.length ? 'Browser storage full: ' + full.join(', ') + ' not added' : added.length ? 'Added ' + added.join(', ') + (bare.length ? '. ' + bare.length + ' left out: scenery not in your copy' : carless.length ? '. ' + carless.length + ' left out: car not in your copy' : bad.length ? '. ' + bad.length + ' not valid' : ': see the track and replay menus') + (kept ? '' : '. Gone when you close the page') : carless.length ? 'Its car, ' + carless[0] + ', is not in your copy of the game' : bare.length ? 'Its scenery, ' + bare[0] + ', is not in your copy of the game' : bad.length ? 'Only valid .TRK and .RPL files can be added' : 'Nothing added');
    files.list();
    return { added, bad, full, bare, kept, taken: go ? [] : taken };
  }
  addEventListener('dragover', e => { e.preventDefault(); });
  // (the MT-32's two ROM files dropped on the page: kept in this browser (setup.js), for ?mt32; anything else as before. Issue 13)
  addEventListener('drop', async e => { e.preventDefault(); if (!e.dataTransfer || !e.dataTransfer.files.length) return;
    const all = [...e.dataTransfer.files], roms = all.filter(f => f.size === 65536 || f.size === 524288), rest = all.filter(f => !roms.includes(f));
    if (roms.length && window.StuntsSetup) { const now = await StuntsSetup.storeRoms(await Promise.all(roms.map(async f => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) }))));
      if (now) say(now.control && now.pcm ? 'MT-32 ROMs kept: turn on MT-32 music in Effects (E) after a reload' : 'MT-32: now the ' + (now.control ? 'PCM' : 'control') + ' ROM'); }
    if (rest.length && !(window.trkDrop && trkDrop(rest))) addFiles(rest); });   // (on the track menu: into its Import box, below)

  // the list of them: F6, or on a phone its button on the Options screen. A line each, saved with a click or a tap. The
  // game goes on behind it, with its keys
  const files = (() => {
    const box = document.createElement('div'), art = UI.sheet(), roll = document.createElement('div'), list = UI.sheet(), bar = UI.sheet(), hits = document.createElement('div'), shut = UI.button('Close', { green: true }), W = 204, IN = W - 14, KIND = { TRK: 'Track', RPL: 'Replay', HIG: 'Best times' };
    const css = document.createElement('style');
    css.textContent = `
      #files { position: fixed; z-index: 11; display: none; cursor: auto; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; }
      #files .roll { position: absolute; overflow: hidden auto; scrollbar-width: none; touch-action: pan-y; overscroll-behavior: contain; }
      #files .roll button { position: absolute; left: 0; width: 100%; padding: 0; border: 0; background: none; outline: 0; cursor: pointer; touch-action: pan-y; }`;
    document.head.appendChild(css); box.id = 'files'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Your files'); roll.className = 'roll'; roll.append(list.cv, hits); bar.cv.style.position = 'absolute'; box.append(art.cv, roll, bar.cv, shut.el); document.body.appendChild(box);
    let names = [], L = null, on = false, hot = -1, down = -1, told = null;
    const rowsAt = (v, n) => { const tap = coarse.matches ? Math.ceil(40 / v) : 0, low = !!tap && innerWidth > innerHeight, rh = Math.max(16, tap), bh = low ? 35 : Math.max(16, tap), fixed = 6 + 17 + 4 + 35 + (low ? 0 : 4 + bh) + 7; return { rh, bh, low, n: Math.min(Math.max(n, 3), 12, Math.floor(((innerHeight - 8) / v - fixed) / rh)), h: fixed }; };
    function fitList() {
      const ww = innerWidth, most = ww < innerHeight * .8 ? ww - 12 : Math.max(ww * .415, Math.min(ww - 16, 416));
      const [u, l] = UI.dots(v => { const l = rowsAt(v, names.length); return W * v <= most && l.n >= Math.min(names.length, 3) && l; }) || [1.25, rowsAt(1.25, names.length)];
      L = { ...l, u, n: Math.max(1, l.n) }; L.h += L.n * L.rh; const px = v => v * u + 'px', H = names.length * L.rh; L.long = names.length > L.n; L.lw = IN - (L.long ? 10 : 0);
      box.style.top = Math.round((innerHeight - L.h * u) / 2) + 'px'; box.style.right = ww < innerHeight * .8 ? Math.round((ww - W * u) / 2) + 'px' : `max(${6 * u}px, env(safe-area-inset-right))`;
      Object.assign(roll.style, { left: px(7), top: px(23), width: px(L.lw), height: px(L.n * L.rh) }); art.size(W, L.h, u); list.size(L.lw, Math.max(1, H), u); shut.at(L.low ? 48 : 60, L.bh, u, W - 7 - (L.low ? 48 : 60), L.h - 7 - L.bh);   // (low: a phone on its side, Close beside the display)
      bar.cv.style.display = L.long ? 'block' : 'none'; if (L.long) { const t = Math.max(12, Math.round((L.n * L.rh) ** 2 / H)); L.free = L.n * L.rh - t; bar.size(8, t, u); bar.button(0, 0, 8, t, false, false, 1); bar.cv.style.left = px(W - 16); }
      hits.textContent = ''; names.forEach((n, i) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.i = i; b.setAttribute('aria-label', 'Save ' + n); b.style.top = px(i * L.rh); b.style.height = px(L.rh); hits.appendChild(b); });
      scrolled(); draw(); names.forEach((_, i) => line(i));
    }
    const scrolled = () => { if (L.long) bar.cv.style.top = (23 + Math.round(L.free * roll.scrollTop / Math.max(1, roll.scrollHeight - roll.clientHeight))) * L.u + 'px'; };
    function draw() {
      const sl = UI.slim(), q = { x: 7, y: 27 + L.n * L.rh, w: IN - (L.low ? 51 : 0), h: 35 }; art.panel(0, 0, W, L.h); art.title({ x: 7, y: 6, w: IN, h: 13 }, 'Your files');
      art.sunk({ x: 6, y: 22, w: IN + 2, h: L.n * L.rh + 2 }, UI.COL.plate); if (!names.length) art.text('None yet', W / 2, 23 + ((L.n * L.rh - 8) >> 1), UI.COL.light, sl, '#000', 'center');
      art.display(q); if (told) art.icon('tick', q.x + 5, q.y + 5, UI.COL.greenLight);
      const t = told || (names.length ? (coarse.matches ? 'Tap a file to save a copy with your downloads.' : 'Click a file to save a copy with your downloads.') : 'Save a replay or a track in the game, and it is here.') + (coarse.matches ? '' : ' To add one, drop a .TRK or .RPL file on the page.');
      UI.lines(t, q.w - (told ? 24 : 11), sl).slice(0, 3).forEach((l, i) => art.text(l, q.x + (told ? 18 : 5), q.y + 4 + i * 10, told ? UI.COL.greenLight : UI.COL.teal, sl));
    }
    function line(i) {
      const n = names[i]; if (!n) return; const sl = UI.slim(), y = i * L.rh, t = y + ((L.rh - 8) >> 1), b = { x: L.lw - 34, y: y + ((L.rh - 14) >> 1) - (L.rh > 20 ? 3 : 0), w: 32, h: L.rh > 20 ? 20 : 14 }, [a, k] = n.split('.');
      list.c.clearRect(0, y, L.lw, L.rh); if (i) list.rule(1, y - 1, L.lw - 2); if (hot === i) list.box(0, y, L.lw, L.rh - 1, UI.COL.focus);   // (hot: under the mouse, or where the keys are)
      list.text(a, 4, t, UI.COL.yellow, UI.wide(), '#000'); list.text(KIND[k] || '.' + k, 84, t, UI.COL.white, sl, '#000'); list.press(b, 'Save', { down: down === i });
      if (hot === i) { const r = { x: 0, y, w: L.lw, h: L.rh - 1 }; if (UI.by.mouse) list.hover(r, 1); else list.mark(r); }
    }
    const set = (h, d) => { const w = [hot, down]; hot = h; down = d; for (const i of new Set([...w, h, d])) line(i); }, at = e => { const b = e.target.closest('button'); return b ? +b.dataset.i : -1; };
    hits.addEventListener('pointermove', e => { if (UI.by.mouse && at(e) !== hot) set(at(e), down); }); hits.addEventListener('pointerleave', () => set(-1, -1));
    hits.addEventListener('pointerdown', e => set(hot, at(e))); for (const ev of ['pointerup', 'pointercancel']) hits.addEventListener(ev, () => set(hot, -1));
    hits.addEventListener('click', e => {
      const n = names[at(e)]; if (!n) return; document.activeElement.blur();   // (the keys stay the game's)
      let d; try { d = Uint8Array.from(atob(load('stunts:' + n) || ''), c => c.charCodeAt(0)); } catch (_) { told = n + ' could not be read.'; return draw(); }
      const url = URL.createObjectURL(new Blob([d])), l = document.createElement('a');
      l.href = url; l.download = n; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000); told = 'Saved ' + n + ', with your other downloads.'; draw();
    });
    UI.by.change(() => { if (on) set(UI.by.mouse ? -1 : hot, down); });
    roll.addEventListener('scroll', scrolled, { passive: true });
    for (const ev of ['pointerdown', 'pointerup', 'pointermove', 'click', 'wheel']) box.addEventListener(ev, e => e.stopPropagation(), { passive: true });   // (not the game's mouse)
    // (by the keys or a pad: up and down through them, Enter saves, Esc closes)
    const step = d => { if (!names.length) return; const i = hot < 0 ? d > 0 ? 0 : names.length - 1 : Math.max(0, Math.min(names.length - 1, hot + d)), y = i * L.rh * L.u, h = L.rh * L.u; set(i, -1); if (y < roll.scrollTop) roll.scrollTop = y; else if (y + h > roll.scrollTop + roll.clientHeight) roll.scrollTop = y + h - roll.clientHeight; };
    const byKey = c => { const g = { ArrowUp: -1, ArrowDown: 1, PageUp: -8, PageDown: 8, Home: -1e4, End: 1e4 }[c]; if (g) step(g); else if (c === 'Escape') api.show(false); else if (/^(Enter|NumpadEnter|Space)$/.test(c)) { const b = hits.children[hot]; if (b) b.click(); } else return /^Arrow/.test(c); return true; };
    const api = { byKey, get up() { return on; }, show(yes = !on) { if (yes && !UI.ready()) return; on = yes; told = null; box.style.display = on ? 'block' : 'none'; if (on) { roll.scrollTop = 0; api.list(); } },
      list() { if (!on) return; names = []; try { for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); if (key.startsWith('stunts:')) names.push(key.slice(7)); } } catch (_) {} names.sort(); hot = down = -1; fitList(); } };
    shut.el.addEventListener('click', () => { shut.el.blur(); api.show(false); });
    addEventListener('resize', () => { if (on) fitList(); });
    return api;
  })();

  // ---- page keys (before the game sees them)
  // (fullscreen on or off: in the desktop app its window, which the app may have made fullscreen already at the start, so
  // the page's own fullscreen inside it changed nothing you could see and the second press left the window fullscreen)
  const fullscreen = () => {
    if (window.stuntsHost && stuntsHost.fullscreen) { if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); stuntsHost.fullscreen(false); } else stuntsHost.fullscreen('toggle'); }
    else if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
  };
  // ---- the page's own buttons on the game's screens, by the arrows and Enter, or a pad, as the game's: the game knows only its own, and its
  // highlight never came to them. On the track menu up goes to Import / Export; on the Options screen the second box lies between the list's
  // last line and its first; in the editor the tabs lie over the top row of pieces. Down (or Esc) goes back; any move of the mouse too
  const reach = (() => {
    let at = -1, set = '', list = [], from = 0;   // (which of the buttons; whose they are; from: -1 come in from the list's first line, 1 from its last)
    const seen = e => e && e.getClientRects().length > 0, mark = () => list.forEach((e, i) => { if (i === at) e.dataset.on = '1'; else delete e.dataset.on; });
    const where = () => document.querySelector('dialog[open], #setup') || window.stuntsFilebox || files.up ? '' : window.stuntsOptions ? 'opt' : window.stuntsBox ? '' : window.stuntsEditor ? 'ed' : view && view.previewView ? 'map' : '';
    const of = w => [...document.querySelectorAll(w === 'map' ? '#trkbin, #trkbtn, #rndbtn' : w === 'opt' ? '#optmore button' : '#edtabs button')].filter(seen).map(e => [e, e.getBoundingClientRect()]).sort(([, a], [, b]) => a.top - b.top || a.left - b.left).map(a => a[0]);   // (as they stand: line by line)
    const next = d => { const r = list[at].getBoundingClientRect(), l = list.map((e, i) => [i, e.getBoundingClientRect()]).filter(([, q]) => (q.top - r.top) * d > 4).sort(([, a], [, b]) => (a.top - b.top) * d || Math.abs(a.left - r.left) - Math.abs(b.left - r.left)); return l.length ? l[0][0] : -1; };   // (the one below it, 1, or above, -1: the box can have two lines)
    const off = () => { at = -1; mark(); list = []; set = ''; };
    // (the Options list is a box of the game's itself: whether it is that one, and not another over it, line says)
    // (the line of the game's Options that is lit, white from its first letter on: 1 the last, -1 the first, 0 another or none)
    const line = () => {
      const b = StuntsUI.listBox(); if (!b) return 0; let y0 = 0, y1 = 0;
      for (let y = b.y0 + 14; y < b.y1; y++) { let run = 0, all = 0; for (let x = b.x0 + 4; x < b.x1; x++) { run = (rgb[scr[y * 320 + x]] & 0xFFFFFF) === 0xFFFFFF ? run + 1 : 0; all = Math.max(all, run); } if (all > 16) { y0 = y0 || y; y1 = y; } }
      return !y0 ? 0 : y1 > b.y1 - 9 ? 1 : y0 < b.y0 + 22 ? -1 : 0;
    };
    const beside = () => { const a = window.stuntsEditorAt; return !!a && mem[a + ED_SIDE] === 1 && mem[a + ED_LINE] === 0; };
    const go = (w, i, f = 0) => { list = of(w); if (!list.length) return false; set = w; at = Math.min(i, list.length - 1); from = f; if (f < 0) for (let n; (n = next(1)) >= 0;) at = n; mark(); return true; };   // (come into from below: its lowest line)
    addEventListener('pointermove', e => { if (at >= 0 && (e.movementX || e.movementY)) off(); }, true);
    return {
      get on() { if (at >= 0 && (where() !== set || !seen(list[at]))) off(); return at >= 0; }, off,
      press(c) {   // (true: taken)
        const w = where();
        if (this.on) {
          if (/^(Enter|NumpadEnter|Space)$/.test(c)) { const e = list[at]; if (set === 'ed') { e.click(); at = list.indexOf(e); } else { off(); e.click(); } return true; }
          if (c === 'ArrowLeft' || c === 'ArrowRight') { at = Math.max(0, Math.min(list.length - 1, at + (c === 'ArrowLeft' ? -1 : 1))); mark(); return true; }
          if (c === 'Escape') { off(); return true; }
          if (set === 'opt' && /^Arrow(Up|Down)$/.test(c)) { const n = next(c === 'ArrowDown' ? 1 : -1); if (n >= 0) { at = n; mark(); return true; } }
          if (c === 'ArrowUp' || c === 'ArrowDown') { const on = set === 'opt' && (c === 'ArrowDown' ? from > 0 : from < 0), up = c === 'ArrowUp' && set !== 'opt'; if (!up) off(); return !on; }   // (from the list's end on to its start: the game's own step)
          return false;
        }
        if (w === 'map') return c === 'ArrowUp' && go(w, of(w)[0] && of(w)[0].id === 'trkbin' ? 1 : 0);   // (not onto the bin: that is a step to the left)
        if (w === 'ed') return c === 'ArrowUp' && beside() && go(w, 0);
        if (w === 'opt' && (c === 'ArrowDown' || c === 'ArrowUp')) { const l = line(); return c === 'ArrowDown' ? l > 0 && go(w, 0, 1) : l < 0 && go(w, 0, -1); }
        return false;
      },
      key(e, down) { return down && !e.altKey && !e.ctrlKey && !e.metaKey && !(typeof typing === 'function' && typing()) && (e.repeat && this.on && !/^Arrow/.test(e.code) || this.press(e.code)); },
    };
  })();
  const swallowed = new Set();
  window.qolKey = (e, down) => {
    if (ask.up && down) { if (!e.repeat) { if (e.code === 'KeyY' || ask.onYes && /^(Enter|NumpadEnter|Space)$/.test(e.code)) ask.answer(true); else if (/^(KeyN|Escape|Enter|NumpadEnter|Space)$/.test(e.code)) ask.answer(false); } return true; }   // (a question up: nothing reaches the game; keys let go do, the Enter that picked Re-Start Driving)
    if (down && !e.repeat) swallowed.delete(e.code);
    if (!down && swallowed.has(e.code)) { swallowed.delete(e.code); if (held.delete(e.code)) send(e.code, false); if (e.code === 'KeyQ') rewindStop(); return true; }   // (Q let go: the rewind stops. A key first pressed on the page's button and held on into the game went down there by its repeats: let go there too)
    let mine = false;
    if (window.stuntsEditor && /^F([6-9]|10)$/.test(e.code)) return false;   // (in the track editor F1 to F10 are its pages of pieces)
    if (e.code === 'KeyR' && !e.ctrlKey && !e.altKey && !e.metaKey && !(typeof typing === 'function' && typing()) && (driving() || restarting)) { if (down && !e.repeat) restart(); mine = true; }
    else if (e.code === 'Backspace' && !e.ctrlKey && !e.altKey && !e.metaKey && (panel() || going2)) { if (down && !e.repeat) driveOn(); mine = true; }   // (in the replay: back to driving)
    else if (e.code === 'KeyM' && !e.ctrlKey && !e.altKey && !e.metaKey && byMouse() && (driving() || panel())) { if (down && !e.repeat) keysSteer(); mine = true; }   // (M with the mouse steering: the keys again)
    else if (e.code === 'Enter' && e.altKey) { if (down && !e.repeat) { fullscreen(); } mine = true; }
    else if (e.code === 'KeyF' && !(typeof typing === 'function' && typing()) && !e.altKey && !e.ctrlKey && !e.metaKey && !(e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) && !document.querySelector('#trkio[open], #trkrnd[open]') && !document.getElementById('setup')) {   // (F: fullscreen anywhere in the game; not while a name or a code is being typed, in the game or in the page's boxes)
      if (down && !e.repeat) { fullscreen(); } mine = true;
    }
    else if (e.code === 'F9') { if (down && !e.repeat) { muted = !muted; store('stunts-mute', muted ? '1' : '0'); applyVol(); say(muted ? 'Sound off' : 'Sound on'); } mine = true; }
    else if (e.code === 'F7' || e.code === 'F8') {
      if (down) { vol = Math.max(0, Math.min(1, Math.round((vol + (e.code === 'F8' ? 0.1 : -0.1)) * 10) / 10)); muted = false; store('stunts-vol', vol); store('stunts-mute', '0'); applyVol(); say('Volume ' + Math.round(vol * 100) + '%'); }
      mine = true;
    }
    else if (e.code === 'F10') { if (down && !e.repeat && typeof frame === 'function') frame.shot = true; mine = true; }   // (F10: a screenshot, main.js; F1-F4 are the game's own)
    else if (e.code === 'Backquote' && !(typeof typing === 'function' && typing())) {   // (with Shift: the log of the last minute saved, the box turned on first when it wasn't; with Alt: the speed test)
      if (down && !e.repeat) { if (e.altKey) { if (!perfOn) perfShow(true); if (window.stuntsPerfLog) stuntsPerfLog.speed(say); } else if (!e.shiftKey) perfShow(!perfOn); else if (!perfOn) { perfShow(true); say('Performance log on: Shift and this key again to save it'); } else { const s = window.stuntsPerfLog && stuntsPerfLog.save(); say(s === false ? 'Nothing logged yet' : 'Performance log saved: the last ' + s + ' seconds'); } }
      mine = true; }   // (the key left of 1: how it runs)
    else if (e.code === 'KeyQ' && !e.ctrlKey && !e.altKey && !e.metaKey && !(typeof typing === 'function' && typing()) && (driving() || rwHeld)) {   // (Q: rewind, see above)
      if (down && !e.repeat && noRewind()) say('Rewind is off with 1:1 steering');
      else if (down && !e.repeat) { rewindStop(); rewindOnce(); rwHeld = setInterval(rewindOnce, 300); } else if (!down) rewindStop();
      mine = true;
    }
    else if (files.up && down && files.byKey(e.code) || reach.key(e, down)) mine = true;   // (your files, or a button of the page's reached from the game's: the arrows and Enter are theirs)
    else if (e.code === 'F6') { if (down && !e.repeat) files.show(); mine = true; }
    if (mine) { e.preventDefault(); if (down) swallowed.add(e.code); if (held.delete(e.code)) send(e.code, false); return true; }   // (held on from the game to the page's: let go in the game, or it stayed down there; so did the R or Q that ended a pause)
    if (down) held.add(e.code); else held.delete(e.code);
    return false;
  };

  // ---- switching away: let go of every held key (their releases never arrive) and pause a race
  // (letGo: everything the game still believes is held, whatever holds it: the keyboard, a gamepad, its joystick, a wheel, a
  // finger on the touch buttons, Q's rewind. The Effects menu calls it as it opens (fx.js): what is let go of in there never
  // reached the game, and the car drove off by itself afterwards)
  const letGo = window.qolLetGo = () => {
    touch.letGo(); StuntsRace.letGo(); for (const c of held) send(c, false);
    held.clear(); pad.release(); k[1033] = k[1034] = k[1035] = 0; rewindStop();
    if (window.stuntsWheel && stuntsWheel.letGo) stuntsWheel.letGo();
  };
  // (once: the focus lost and then out of sight, a moment apart, are one leaving, and a second P set the race going again. That it
  // is paused is known here only a little later)
  let awayAt = -1e4;
  const away = () => { letGo(); if (racing() && !window.stuntsPaused && performance.now() - awayAt > 1000) { awayAt = performance.now(); tap('KeyP'); } };
  addEventListener('blur', away); addEventListener('blur', () => { gone = true; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });

  // ---- gamepad (standard mapping)
  const pad = {
    down: new Map(),   // code -> pressed by the pad
    set(code, on) { if (!!this.down.get(code) === on) return; this.down.set(code, on); this.to(code, on); if (on) { touched = false; startAudio(); } },
    to(code, on) { if (code === 'Escape' && on) Atomics.store(k, 1038, 1); if (/^Key/.test(code)) StuntsRace.press(code, on); else send(code, on); },   // (a letter through the page's key handler: some are the page's own, H and Q, and D is remembered there. k[1038]: Esc by its B, worker.js)
    release() { for (const [c, on] of this.down) if (on) this.to(c, false); this.down.clear(); },
  };
  addEventListener('keydown', () => { k[1038] = 0; }, true);
  let padMode = null, hatAxis = -1; const eaten = new Set(), held9 = new Set(), stale = new Set();   // (in menus: the pad's buttons the page has taken; those the game got)
  // the d-pad: its buttons (the standard mapping), or one hat axis as a pad in DirectInput mode reports it (8BitDo's D
  // mode): -1 up, then 2/7 a step clockwise round to 1 up-left; at rest out past 1 (that is how its axis is found)
  function dpad(gp) {
    const bt = i => !!(gp.buttons[i] && gp.buttons[i].pressed), d = { u: bt(12), d: bt(13), l: bt(14), r: bt(15) };
    if (hatAxis < 0) hatAxis = gp.axes.findIndex((v, i) => i >= 2 && Math.abs(v) > 1.05);
    const v = hatAxis >= 0 ? gp.axes[hatAxis] : 9;
    if (Math.abs(v) <= 1.05) {
      const dir = ((Math.round((v + 1) * 3.5) % 8) + 8) % 8;   // (0 up, 1 up-right ... 6 left, 7 up-left)
      d.u = d.u || dir === 7 || dir <= 1; d.r = d.r || dir >= 1 && dir <= 3; d.d = d.d || dir >= 3 && dir <= 5; d.l = d.l || dir >= 5 && dir <= 7;
    }
    return d;
  }
  const STEER_FULL = 200;   // the steering angle the stick's end stands for (it builds ~140 a second held)
  let padN = 0, dSteer = -1e4, again8 = false, going = false, gone = false;   // (gone: the window left with something on the pad held)
  function pollPad(now) {
    void reach.on;   // (a menu opened by its own button while one of the page's was marked: that mark goes, or there were two)
    const gp = navigator.getGamepads ? [...navigator.getGamepads()].find(g => g && g.connected) : null;
    { const n = gp ? gp.buttons.reduce((a, b) => a + b.pressed, Math.abs(gp.axes[0]) > 0.6 || Math.abs(gp.axes[1]) > 0.6 ? 1 : 0) : 0; if (n > padN) { UI.by.keys(); UI.dev.use('pad', gp); StuntsArrow.away(); StuntsRace.cool(); if (touch.used()) touch.rest(); } padN = n;
      if (touch.used() && gp && now - touch.at > 1200 && (n || gp.mapping === 'standard' && Math.abs(gp.axes[0]) > 0.25)) touch.rest();   // (tapped with the gas held on the pad: driven on with that, no new press, and the finger's buttons stayed)
      if (gone) { if (n && gp.mapping === 'standard') { if (pad.down.size) pad.release(); k[1033] = k[1034] = k[1035] = 0; return; } gone = false; } } padkeys.look(now);   // (a press on it: the menus mark as for the keys, no longer as for the mouse)
    if (!gp || (window.stuntsWheel && stuntsWheel.active)) { if (pad.down.size) pad.release(); k[1032] = 0; hatAxis = -1; return; }   // (a wheel on WebHID drives instead: lgffb.js)
    if (document.querySelector('#fxmenu[open], #trkio[open], #trkrnd[open], #whlmenu[open], #ctlmenu[open], #rsask.on')) { if (pad.down.size) pad.release(); return; }   // (the Effects menu, the track box, the Wheel menu, the list of the controls: the pad works it, fx.js, below, lgffb.js and controls.js; or a question, answered by a finger, the mouse or the keys; none of its presses reach the game)
    const dp = dpad(gp);
    // (also the game's own joystick, on its game port: for its Joystick option and calibration, k[1032..1035]; a pad
    // without a stick, its d-pad)
    const jx = dp.l ? -1 : dp.r ? 1 : gp.axes[0] || 0, jy = dp.u ? -1 : dp.d ? 1 : gp.axes[1] || 0;
    k[1033] = Math.round(jx * 1000); k[1034] = Math.round(jy * 1000);
    // (its buttons while driving only: in the menus they are keys all the same, Enter and Esc, and as a joystick's too A chose twice, and B, a joystick's second, chose as well)
    k[1035] = !driving() ? 0 : (gp.buttons[0] && gp.buttons[0].pressed ? 1 : 0) | (gp.buttons[1] && gp.buttons[1].pressed ? 2 : 0); k[1032] = 1;
    const b = i => { const on = !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.3)); if (!on) stale.delete(i); return on && !stale.has(i); };
    const x = gp.axes[0] || 0, y = gp.axes[1] || 0;
    // (the keyboard for a name has all of the pad, and what is held as it goes is nothing for the game till it is let go of)
    if (padkeys.pad(now, { l: dp.l || x < -0.6, r: dp.r || x > 0.6, u: dp.u || y < -0.6, d: dp.d || y > 0.6 }, gp.buttons)) {
      if (pad.down.size) pad.release(); padMode = 'menu'; k[1033] = k[1034] = k[1035] = 0; for (let i = 0; i < 12; i++) if (gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.3)) stale.add(i); else stale.delete(i);
      for (const [c, on] of [['ArrowLeft', dp.l || x < -0.6], ['ArrowRight', dp.r || x > 0.6], ['ArrowUp', dp.u || y < -0.6], ['ArrowDown', dp.d || y > 0.6]]) if (on) eaten.add(c); else eaten.delete(c);
      return;
    }
    const mode = driving() || rwHeld ? 'race' : 'menu';   // (Y held: winding back runs as a replay does)
    const PAD = UI.dev.PAD, on = (c, m = mode) => [].concat(PAD[m][c]).some(n => n > 11 ? [dp.u, dp.d, dp.l, dp.r][n - 12] : b(n));   // (which button is which key's: ui.js, for the signs too)
    if (mode !== padMode) { pad.release(); padMode = mode; stale.clear(); if (mode === 'race' && (dp.u || dp.d)) dSteer = 1 / 0; for (const i of mode === 'menu' ? [0, 1, 2, 3, 4, 5, 6, 7, 8] : [2, 3, 4, 5, 8, 9, 10, ...fromB ? [1] : []]) if (gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.3)) stale.add(i); }   // (the gas still held as the race ends is no Enter on the results; Start is: it opens the panel and its menu in one. And the button that ended a pause only did that: Start held on opened the race menu too, X took another camera. The pedals held on do drive)
    if (mode === 'race') {
      // steering by how far the stick is pushed: the game turns the wheel while a key is held and centres it
      // when let go, so the key is held until the car's steering angle (playerstate.car_steeringAngle) reaches
      // the stick's share of full lock, then let go, as a player feathers it
      const steer = dp.l ? -1 : dp.r ? 1 : Math.abs(x) < 0.15 ? 0 : x;
      const ang = (r16(PS + cs(0x20)) << 16) >> 16, tgt = steer * STEER_FULL;
      const full = Math.abs(steer) >= 0.92;
      const own = !!r8(S.byte_3FE00);   // (the game reading the joystick itself: steering and pedals are its, not keys as well)
      pad.set('ArrowRight', !own && steer > 0 && (full || ang < tgt - 6));
      pad.set('ArrowLeft', !own && steer < 0 && (full || ang > tgt + 6));
      pad.set('ArrowUp', !own && on('ArrowUp')); pad.set('ArrowDown', !own && on('ArrowDown'));
      for (const c of ['Space', 'Enter', 'KeyC', 'KeyQ', 'Escape', 'KeyG']) pad.set(c, on(c));
      // (up and down of the cross not while it steers: a thumb rolls over them)
      if (dp.l || dp.r) dSteer = now; else if (dSteer > now && !dp.u && !dp.d) dSteer = -1e4; const free = now - dSteer > 1500;
      pad.set('KeyH', on('KeyH') && free); pad.set('KeyD', on('KeyD') && free);
      if (on('KeyR') && !again8) restart(); again8 = on('KeyR');
    } else {
      const own = !!r8(S.byte_3FE00);   // (the game reading the joystick itself, in menus too: stick and d-pad are its, no keys as well)
      // (the track editor: Menu checks the track, the game's own C. Held on as the answer comes up, it would shut it at once)
      if (window.stuntsEditor && !window.stuntsBox && !window.stuntsFilebox && !typing() && on('KeyC', 'ed')) { stale.add(PAD.ed.KeyC); tap('KeyC'); }
      const now = { ArrowLeft: dp.l || x < -0.6, ArrowRight: dp.r || x > 0.6, ArrowUp: dp.u || y < -0.6, ArrowDown: dp.d || y > 0.6, Enter: !window.stuntsPaused && on('Enter'), Escape: !window.stuntsPaused && on('Escape') }, ed = !!window.stuntsEditor && !window.stuntsBox && !window.stuntsFilebox;
      if (now.Escape && !held9.has('Escape') && !eaten.has('Escape') && !files.up && panel()) { eaten.add('Escape'); fromB = true; setTimeout(() => { fromB = false; }, 1500); driveOn(); }   // (B in the replay: back to driving, and held on it is no brake there)
      for (const c in now) {   // (first the page's own buttons and its box of files, see reach; what they take the game never sees)
        if (!now[c]) { eaten.delete(c); pad.set(c, false); continue; } if (eaten.has(c)) continue;
        if (!pad.down.get(c) && !held9.has(c) && (files.up ? files.byKey(c) : reach.press(c))) { eaten.add(c); continue; }
        held9.add(c); if (!own || !/^Arrow/.test(c)) pad.set(c, true);
      }
      for (const c of [...held9]) if (!now[c]) held9.delete(c);
      if (own && (eaten.size || reach.on)) k[1033] = k[1034] = 0;
      const word = typing();   // (a name being typed: no letter of a button's in it)
      // (the track editor: X hops between the map and the pieces, the shoulder buttons turn the pages, Y changes Track and Terrain)
      again8 = on('KeyR', 'race'); pad.set('KeyH', !word && on('KeyH')); pad.set('KeyC', !word && !ed && !!(view && view.raceView) && !window.stuntsPaused && r8(S.game_replay_mode) !== 0 && on('KeyC'));   // (the other look; and the camera in a replay)
      pad.set('Space', ed && on('Space', 'ed'));
      // (a pause: any button goes on, as any key does, and does nothing else: B or Start, as Esc and Enter, opened the race menu with it. A short press: the game waits till the key is let go of, and the gas was held)
      { const go = !!window.stuntsPaused && !word && [0, 1, 2, 3, 4, 5, 6, 7, 9].some(b); if (go && !going) tap('Space'); going = go; } for (const c of ['NumpadSubtract', 'NumpadAdd']) pad.set(c, ed && on(c, 'ed'));
      const other = on('Terrain', 'ed'); if (ed && other && !eaten.has('Y')) { eaten.add('Y'); const t = document.querySelector('#edtabs button[aria-selected="false"]'); if (t) t.click(); } if (!other) eaten.delete('Y');
    }
  }
  addEventListener('gamepaddisconnected', () => { if (driving() && !window.stuntsPaused && UI.dev.kind === 'pad' && performance.now() - awayAt > 1000) { awayAt = performance.now(); tap('KeyP'); say('The gamepad is gone: paused'); } });
  addEventListener('gamepadconnected', e => say('Gamepad: ' + e.gamepad.id.replace(/\s*\(.*$/, '')));

  // ---- touch: on a phone or tablet, buttons over the race (steer, accelerate, brake, gears; along the top the camera, the look,
  // the effects, the ghost, 3D, and the rewind, restart, menu), each a key held while it's touched, as the keyboard's (through
  // the page's key handler: Q rewinds, R restarts); menus and the replay panel are worked by tapping, as with the mouse. Only
  // once the screen has been touched: a computer with a mouse never sees them. Drawn with the page's kit (ui.js), as the race
  // display (racehud.js), in dots of the same size
  const touch = (() => {
    const root = document.createElement('div'); root.id = 'touch';
    const css = document.createElement('style');
    css.textContent = `
      #touch { position: fixed; inset: 0; padding-bottom: max(14px, env(safe-area-inset-bottom)); z-index: 9; pointer-events: none; display: none; touch-action: none; user-select: none; -webkit-user-select: none; }
      #touch.on { display: block; }
      #touch button { pointer-events: auto; touch-action: none; border: 0; padding: 0; background: none; -webkit-tap-highlight-color: transparent; opacity: .88; }
      #touch > button { position: absolute; }
      #touch button.down { opacity: 1; }
      #touch button canvas { display: block; position: static; transform: none; image-rendering: pixelated; pointer-events: none; }
      #touch .top { position: absolute; left: max(12px, env(safe-area-inset-left)); right: max(12px, env(safe-area-inset-right)); top: max(10px, env(safe-area-inset-top));
        display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px 12px; }
      #touch .top div { display: flex; gap: 6px; } #touch .top div:last-child { margin-left: auto; }
      #touch.auto .gear, #touch .none { display: none; }`;
    document.head.appendChild(css);
    // (where each driving button sits: from the screen's edges, past a phone's notch and home bar (at the bottom #touch's padding),
    // above the race display's plates in the bottom corners, on an upright screen below the picture (--low). --big: their size,
    // whole dots, as large as there is room for two of them and the --gap, one above the other. All three set in paint)
    const E = 'max(12px, env(safe-area-inset-left))', R = 'max(12px, env(safe-area-inset-right))';
    const BIG = 'var(--big)', GAP = 'var(--gap)', BB = 'var(--low)';
    const cam = () => r8(S.cameramode) & 3, og = () => typeof OG_MODE !== 'undefined' && OG_MODE;
    // [key, picture, word, class, css place, green, shown]: the last ones, functions where they change
    const DRIVE = [
      ['ArrowLeft', '<', '', 'big', `left:${E};bottom:${BB}`],
      ['ArrowRight', '>', '', 'big', `left:calc(${E} + ${BIG} + ${GAP});bottom:${BB}`],
      ['ArrowUp', '^', '', 'big', `right:${R};bottom:calc(${BB} + ${BIG} + ${GAP})`, () => true],
      ['ArrowDown', 'v', '', 'big', `right:calc(${R} + ${BIG} + ${GAP});bottom:${BB}`],
      ['KeyA', 'up', 'Gear', 'gear', `right:${R};bottom:${BB}`],
      ['KeyZ', 'down', 'Gear', 'gear', `right:calc(${R} + ${BIG} + ${GAP});bottom:calc(${BB} + ${BIG} + ${GAP})`],
    ], LEFT = [
      ['KeyC', () => 'cam' + cam(), () => ['In car', 'High', 'Chase', 'TV'][cam()]],
      ['KeyH', 'hd', () => og() ? 'Off' : 'On', '', '', () => !og()],   // (the HD look or the original's, as H)
      ['KeyE', 'looks', 'Effects', '', '', null, () => !og() && !!document.getElementById('fxbtn')],
      ['KeyG', 'ghost', 'Ghost', '', '', () => view.ghostOn, () => view && view.ghostAvail],
      ['KeyV', 'glasses', '3D', '', '', () => true, () => !og() && !!window.stuntsStereo],
      ['KeyL', 'scene', 'Lighting', '', '', () => view.giOn, () => typeof LIGHT !== 'undefined' && LIGHT && !og() && view.giAvail !== false],
    ], RIGHT = [
      ['KeyT', () => 'opp' + (r8(S.followOpponentFlag) ? 1 : 0), () => r8(S.followOpponentFlag) ? 'Rival' : 'You', '', '', null, () => !!r8(S.gameconfig + 6)],   // (the opponent's view, as T; only with an opponent)
      ['KeyQ', 'rewind', 'Rewind'], ['KeyR', 'restart', 'Restart'], ['Escape', 'menu', 'Menu'],
    ];
    const press = StuntsRace.press, val = f => typeof f === 'function' ? f() : f;
    const all = [], ups = [], letGo = () => { for (const f of ups) f(); };   // (letGo: each button let go of, as if the finger was lifted)
    // (an arrow of dots, n from its tip to its back)
    function arrow(p, d, x, y, col) { const n = 11; for (let i = 0; i < n; i++) { const a = d === '<' || d === '^' ? i : n - 1 - i; if (d === '<' || d === '>') p.box(x + i, y + n - 1 - a, 1, 2 * a + 1, col); else p.box(x + n - 1 - a, y + i, 2 * a + 1, 1, col); } }
    function paint() {   // (each drawn again only when it shows something else)
      if (!StuntsUI.ready()) return;
      const dpr = devicePixelRatio || 1, u = StuntsRace.dot(document.getElementById('hud')) / dpr, vm = Math.min(innerWidth, innerHeight), dots = px => Math.ceil(px / u - 1e-6), sm = dots(Math.max(42, Math.min(56, vm * .1)));
      const foot = parseFloat(getComputedStyle(root).paddingBottom), under = innerHeight - document.getElementById('screen').getBoundingClientRect().bottom, gap = Math.max(6, Math.min(22, vm * .03)), below = under > 40 && foot + 2 * dots(44) * u + gap <= under + .03 * (innerHeight - 2 * under);   // (under: the black below the picture)
      // (the room: from the home bar to the picture, or from the plates to the track's name, which hangs 20 dots below the row along the top)
      let low = Math.max(foot, StuntsRace.low && !below ? StuntsRace.low + under + 5 : Math.max(48, Math.min(66, 14 + vm * .1)));
      const room = below ? under - 5 - foot : innerHeight - low - api.top - 20 * u, big = dots(Math.max(44, Math.min(104, Math.max(64, vm * .17), (room - gap) / 2 - u)));
      if (below) low = Math.max(foot, Math.min(low, foot + room - 2 * big * u - gap));
      for (const [k, v] of [['big', big * u], ['low', low], ['gap', gap]]) root.style.setProperty('--' + k, v + 'px');
      for (const o of all) {
        const [code, icon, word, cls, , green, shown] = o.b, off = shown ? !shown() : false, ic = val(icon), w = val(word) || '', on = !!val(green), dn = o.el.classList.contains('down'), k = [u, big, sm, off, ic, w, on, dn].join();
        if (o.k === k) continue; o.k = k; o.el.classList.toggle('none', off); if (off) continue;
        const h = cls ? big : sm, wd = cls ? big : Math.max(sm, StuntsUI.long(w, StuntsUI.slim()) + 10), p = o.p; p.size(wd, h, u);
        if (cls === 'big') { p.button(0, 0, wd, h, on, dn, 3); const side = ic === '<' || ic === '>', x = ((wd - (side ? 11 : 21)) >> 1), y = ((h - (side ? 21 : 11)) >> 1) + (dn ? 1 : 0); arrow(p, ic, x + 1, y + 1, on ? StuntsUI.COL.greenDark : StuntsUI.COL.black); arrow(p, ic, x, y, StuntsUI.COL.white); }
        else StuntsRace.face(p, 0, wd, h, ic, w, on, dn);
      }
      const t = top.getBoundingClientRect(); if (t.height && api.top !== t.bottom) { api.top = t.bottom; paint(); }   // (where the race display's own plates start, racehud.js; and the room for the large buttons)
    }
    const top = document.createElement('div'); top.className = 'top'; const groups = [document.createElement('div'), document.createElement('div')]; top.append(...groups); root.appendChild(top);
    const add = (def, to) => {
      const [code, , , cls, place] = def, b = document.createElement('button'), p = StuntsUI.sheet(); b.type = 'button'; if (cls) b.className = cls; if (place) b.style.cssText = place;
      b.appendChild(p.cv); b.setAttribute('aria-label', { ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Accelerate', ArrowDown: 'Brake', KeyA: 'Gear up', KeyZ: 'Gear down', KeyC: 'Camera', KeyH: 'HD mode', KeyT: 'The other car\'s view' }[code] || val(def[2])); b.dataset.code = code;
      let id = null;
      // (restart: held for a moment, not tapped, so a slip of the finger doesn't throw the race away; the key itself is
      // sent once the hold is long enough)
      const HOLD = code === 'KeyR' ? 450 : 0; let held = 0, sent = false;
      const up = (e, really) => { if (e.pointerId !== id) return; id = null; clearTimeout(held); b.classList.remove('down'); const s = sent; sent = false; const r = really && b.getBoundingClientRect(); const in_ = !!r && e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom; if (s) press(code, false, in_); else if (HOLD && in_) say('Hold Restart to start again'); paint(); };   // (really: let go of on it, not slid off; Effects asks)
      ups.push(() => { if (id != null) up({ pointerId: id }); });
      b.addEventListener('pointerdown', e => {
        e.preventDefault(); e.stopPropagation();   // (not the game's mouse: main.js listens on the window)
        if (id != null) return;
        id = e.pointerId; try { b.setPointerCapture(id); } catch (_) {}
        b.classList.add('down');
        if (HOLD) held = setTimeout(() => { if (id != null) { sent = true; press(code, true); } }, HOLD); else { sent = true; press(code, true); }
        paint();
      });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, e => { e.stopPropagation(); up(e, ev === 'pointerup'); });
      b.addEventListener('pointermove', e => e.stopPropagation());
      b.addEventListener('contextmenu', e => e.preventDefault());
      to.appendChild(b); all.push({ b: def, el: b, p, k: '' });
    };
    for (const d of LEFT) add(d, groups[0]); for (const d of RIGHT) add(d, groups[1]); for (const d of DRIVE) add(d, root);
    document.body.appendChild(root);
    let used = false; const api = window.qolTouch = { root, used: () => used, top: 0, at: 0, letGo, rest() { used = false; } };   // (rest: a pad is played with now, till the next touch)
      // (top: how low the row along the top reaches while it shows, in the page's px)
    const use = e => {
      if (e.pointerType === 'touch') api.at = performance.now();
      if (e.pointerType !== 'touch' || used || e.target.closest && e.target.closest('#padkeys')) return;   // (the pad's own keyboard tapped: still the pad's)
      used = true;
      document.documentElement.style.touchAction = 'none';   // (no scrolling or zooming the game by accident)
    };
    addEventListener('pointerdown', use, true);
    // no zooming the page with two fingers either: Safari on an iPhone ignores the page's no-zoom setting, and stops only for these
    for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) addEventListener(ev, e => e.preventDefault(), { passive: false });
    // shown while racing (not in a replay, its panel is tapped); let go of everything when they go. Once shown they stay
    // through a stall of up to 2 s (a slow phone, a hiccup), so a held button isn't let go of in the middle of a race
    let shown = false;
    setInterval(() => {
      const age = view ? performance.now() - (view.lastFrame || 0) : 1e9;
      // (paused, HD switched: the picture drawn once more is no race going on, and brought them back for those 2 s.
      // Q held: winding back runs as the Replay Menu does, the replay mode on for a moment; they stay, Q stays held)
      const race = view && view.raceView && !window.stuntsPaused && (rwHeld || (r8(S.game_replay_mode) === 0 && (racing() || (shown && age < 2000))));
      const on = used && !!race && !document.getElementById('setup');
      root.classList.toggle('auto', !!r8(PS + cs(0xcc)));   // (gears up and down only with the manual gearbox)
      if (shown) paint();   // (a state an icon shows changed: the camera, the look; paint() does nothing otherwise)
      if (on === shown) return;
      shown = on; api.top = 0; root.classList.toggle('on', on); if (on) paint();
      if (!on) letGo();
    }, 150);
    addEventListener('resize', () => { if (shown) paint(); });
    return api;
  })();

  // ---- typing on a touch screen: where the game reads typed text (a high-score name, the save and load dialogs:
  // typing(), main.js), a Keyboard button; tapped, it brings up the phone's own keyboard (only a tap can), and what is
  // typed goes to the game as keys, through the page's key handler. A hidden text box takes the typing: a phone's
  // keyboard sends no usable key presses for letters, only the text it puts in the box, so the box is compared with
  // what was sent before (letters added: sent; taken away: Backspace). A few spaces kept at its start let Backspace
  // reach the letters already in the game's field
  const padkeys = (() => {
    const PAD = '        ';
    const css = document.createElement('style');
    css.textContent = `
      #typebox { position: fixed; left: 50%; top: 0; width: 1px; height: 1px; opacity: 0; border: 0; padding: 0; font-size: 16px; pointer-events: none; }`;
    document.head.appendChild(css);
    const key1 = UI.button('Keyboard', { id: 'typebtn', icon: 'keys' }), btn = key1.el; Object.assign(btn.style, { position: 'fixed', zIndex: 10, display: 'none' });
    const box = document.createElement('input'); box.id = 'typebox'; box.type = 'text';
    for (const [a, v] of [['autocomplete', 'off'], ['autocorrect', 'off'], ['autocapitalize', 'characters'], ['spellcheck', 'false'], ['enterkeyhint', 'done'], ['aria-label', 'Type a name']]) box.setAttribute(a, v);
    const no1 = UI.button('Cancel', { id: 'typeno' }), no = no1.el; Object.assign(no.style, { position: 'fixed', zIndex: 10, display: 'none' });   // (the game's Load and Save are left by Esc alone, which a phone's keyboard hasn't got)
    document.body.append(btn, no, box);
    // (a character as the key that types it: letters, digits, space and a few marks; others are left out)
    const codeOf = c => /^[a-z]$/i.test(c) ? 'Key' + c.toUpperCase() : /^[0-9]$/.test(c) ? 'Digit' + c
      : { ' ': 'Space', '-': 'Minus', _: 'Minus', '.': 'Period', ',': 'Comma', '\'': 'Quote', '/': 'Slash', '!': 'Digit1', '+': 'Equal', '=': 'Equal' }[c];
    const tap = (code, k) => { if (typeof key !== 'function') return; const ev = { code, key: k, repeat: false, preventDefault() {} }; key(ev, true); key(ev, false); };
    // (a capital, and what lies over another sign on a key, with Shift: the game goes by the key and by that, and had them small, and a dash for _)
    const sendChar = c => { const code = codeOf(c), up = /[A-Z_!+]/.test(c), sh = on => key({ code: 'ShiftLeft', key: 'Shift', repeat: false, preventDefault() {} }, on); if (!code) return; if (up) sh(true); tap(code, c); if (up) sh(false); };
    let last = PAD;
    const reset = () => { box.value = PAD; last = PAD; try { box.setSelectionRange(PAD.length, PAD.length); } catch (_) {} };
    box.addEventListener('keydown', e => {
      e.stopPropagation();   // (the window's own key handler would send it a second time)
      // (letters and Backspace, from a phone's keyboard or one plugged in, change the box's text and go to the game below;
      // the keys that change nothing in it go straight to the game)
      if (!e.isComposing && e.keyCode !== 229 && (e.key === 'Enter' || e.key === 'Escape' || e.key === 'Tab')) { e.preventDefault(); tap(e.key, e.key); }
    });
    box.addEventListener('keyup', e => e.stopPropagation());
    box.addEventListener('input', () => {
      const v = box.value; let i = 0;
      while (i < v.length && i < last.length && v[i] === last[i]) i++;
      for (let n = last.length - i; n > 0; n--) tap('Backspace', 'Backspace');
      for (const c of v.slice(i)) sendChar(c);
      last = v;
      if (v.length < PAD.length) reset();   // (Backspace into the spaces: more of them for the next one)
    });
    // (and the game's field emptied: a high-score name is filled in with the last one, the cursor at its start, so Backspace
    // took nothing away and letters went in front of it; tapped to type, a name is typed afresh. Delete as a keyboard's)
    btn.addEventListener('click', e => { e.stopPropagation(); reset(); box.focus({ preventScroll: true }); for (let i = 0; i < 24; i++) tap('Delete', 'Delete'); });
    no.addEventListener('click', e => { e.stopPropagation(); box.blur(); tap('Escape', 'Escape'); });
    let shown = false;
    setInterval(() => {
      const on = touch.used() && !pads() && typeof typing === 'function' && typing() && !document.getElementById('setup'), off = on && !!window.stuntsFilebox;
      if (on) { const u = StuntsRace.px(), h = Math.max(18, Math.ceil(42 / u)); key1.at(key1.need, h, u); atTop(btn, key1.need * u, h * u, 10); no1.at(no1.need, h, u); const q = btn.getBoundingClientRect(); no.style.top = q.top + 'px'; no.style.left = q.left - no1.need * u - 8 + 'px'; no.style.right = 'auto'; }
      no.style.display = off && btn.offsetWidth ? 'block' : 'none';
      if (on === shown) return;
      shown = on; btn.style.display = on ? 'block' : 'none';
      if (!on) { box.blur(); reset(); }
    }, 150);

    // ---- the same with a pad: a small keyboard of the page's under the game's box. It is there while a pad is what you play with
    // (UI.dev), never for the keys, a mouse alone or a finger. The stick or the cross moves the red mark, A types, X takes a letter
    // away, Menu is Enter, B Esc (at a high score it only puts the keyboard away), and Y puts it away and back: the game's own list
    // and lines have the pad then. In the Load boxes it waits for Y; a letter goes to the first file with it there, as a key does.
    // It is up before the game sees the press: none of what it is given reaches the game but as the key it stands for
    const el = document.createElement('div'), pk = UI.sheet(); el.id = 'padkeys'; el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'Keyboard for a gamepad');
    el.style.cssText = 'position: fixed; z-index: 10; display: none; cursor: pointer; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent'; el.appendChild(pk.cv); document.body.appendChild(el);
    const KW = 16, KH = 15, EDGE = 5;   // (a key and the dot to the next; the frame round them)
    let what = '', gone = true, up = false, rows = [], at = null, col = 0, over = null, held1 = null, lit = null, litTill = 0, was = null, rep = 0, begun = false, line = null, sent = 0, spot = null, spotAt = 0, sig = '';
    // (a Steam Deck has its buttons beside the screen: a tap there is no phone's)
    const pads = () => UI.dev.kind === 'pad' && (!touch.used() || UI.dev.make === 'deck') && !(window.stuntsWheel && stuntsWheel.active);
    // what is in the game's line now, and where its mark stands in it
    const text = () => { let s = ''; for (let i = 0; i < line.n; i++) { const c = mem[line.at + i]; if (!c) break; s += String.fromCharCode(c); } return s.trimEnd(); };
    // (the first letter takes the place of the name filled in; taking away starts at that name's end)
    function type(c) { if (line && !begun && !r16(S.word_42A22)) for (let n = text().length; n > 0; n--) tap('Delete', 'Delete'); begun = true; sendChar(c); }
    function less() { if (!line) return; if (!begun && !r16(S.word_42A22)) for (let n = text().length; n > 0; n--) tap('ArrowRight', 'ArrowRight'); begun = true; tap('Backspace', 'Backspace'); }
    const hide = on => { gone = on; begun = false; };
    const act = { Tab: () => hide(up), Backspace: less, Enter: () => { sent = performance.now(); tap('Enter', 'Enter'); }, Escape: () => { if (what === 'name') hide(true); else { sent = performance.now(); tap('Escape', 'Escape'); } } };
    const press = q => { if (!q || q.k !== 'Tab' && performance.now() - sent < 700) return; lit = q; litTill = performance.now() + 130; if (act[q.k]) act[q.k](); else type(q.k); };   // (Enter or Esc on its way: nothing more till the game has gone on. Nor in its first moment: at a race's end it comes up by itself, perhaps under a thumb)
    // (the keys: what each types or does, and its place. Without what would do nothing in a list of files)
    function lay() {
      const list = !line, out = [], row = (s, y, x = 0) => [...s].map((k, i) => ({ k, x: x + i * KW, y, w: KW - 1, h: KH - 1 }));
      if (!up) return [[{ k: 'Tab', word: 'Keyboard', x: 0, y: 0, w: UI.long('Keyboard', UI.slim()) + 26, h: KH + 1 }]];
      out.push(row('1234567890', 0), row('QWERTYUIOP', KH), row(list ? 'ASDFGHJKL' : 'ASDFGHJKL-', 2 * KH), row(list ? 'ZXCVBNM' : 'ZXCVBNM_', 3 * KH)); if (!list) out[3].push({ k: 'Backspace', x: 8 * KW, y: 3 * KH, w: 2 * KW - 1, h: KH - 1 });
      out.push([['Tab', 'Hide', 3], what === 'name' ? [' ', 'Space', 4] : ['Escape', 'Cancel', 4], ['Enter', 'Done', 3]].map(([k, word, n], i) => ({ k, word, x: [0, 3, 7][i] * KW, y: 4 * KH, w: n * KW - 1, h: KH - 1 }))); return out;
    }
    const set = q => { at = q; if (q) col = q.x + q.w / 2; };
    const first = () => { up = !gone; rows = lay(); set(up ? line && text() ? rows[4][2] : rows[1][0] : null); };   // (on Done where a name is filled in: A alone keeps it)
    function step(dx, dy) {
      const y = rows.findIndex(r => r.includes(at)), r = rows[y]; if (!r) return first();
      if (dx) return set(r[(r.indexOf(at) + dx + r.length) % r.length]);
      const to = rows[(y + dy + rows.length) % rows.length]; at = to.reduce((a, q) => { const d = q => Math.max(0, Math.abs(q.x + q.w / 2 - col) - q.w / 2); return d(q) < d(a) ? q : a; });
    }
    // where the game's box is on its screen, by its red frame (none found: where most of them are)
    function box1() {
      const red = (x, y) => (rgb[scr[y * 320 + x]] & 0xFFFFFF) === 0x0000AA; let x0 = 160, x1 = 160, y0 = 100, y1 = 100;
      while (x0 > 20 && !red(x0, 100)) x0--; while (x1 < 300 && !red(x1, 100)) x1++; while (y0 > 0 && red(x0, y0 - 1)) y0--; while (y1 < 199 && red(x0, y1 + 1)) y1++;
      return y1 - y0 > 20 ? [x0 - 4, y0 - 4, x1 + 5, y1 + 5] : [79, 66, 234, 134];
    }
    // (under the box, or beside it, from its red line on, where that leaves room for larger keys: the lists are tall)
    function place() {
      const r = document.getElementById('screen').getBoundingClientRect(), b = box1(), X = v => r.left + v * r.width / 320, Y = v => r.top + v * r.height / 200, all = rows.flat(), e = up ? EDGE : 0, w0 = Math.max(...all.map(q => q.x + q.w)) + 2 * e, h = Math.max(...all.map(q => q.y + q.h)) + 2 * e;
      const under = [innerWidth - 8, innerHeight - Y(b[3]) - 8], edge = X(b[2] - 3), beside = [innerWidth - edge - 6, innerHeight - 8], size = ([W, H]) => { const g = UI.dots(u => w0 * u <= W && h * u <= H, 1, Math.max(3, r.height / 180)); return g ? g[0] : 0; };
      const a = size(under), c = up ? size(beside) : 0, side = c > a * 1.12, u = up ? side ? c : a || 1 : StuntsRace.px(), d = devicePixelRatio || 1;
      const w = up && !side && what === 'name' ? Math.max(w0, Math.min(Math.floor((X(b[2]) - X(b[0])) / u), Math.floor((innerWidth - 8) / u))) : w0;   // (at a high score as wide as the game's box and close under it: the speeds it lies over stuck out)
      const x = !up ? X(b[2] - 9) - w * u : side ? edge + (beside[0] + 6 - w * u) / 2 : (X(b[0]) + X(b[2]) - w * u) / 2, y = !up ? Y(b[3] - 4.5) - h * u / 2 : side ? (Y(b[1]) + Y(b[3]) - h * u) / 2 : w > w0 ? Y(b[3] - 2) : Y(b[3]) + 2 * u;   // (put away: its sign on the box's lower edge, where none of the game's words are)
      return { u, w, h, e, ex: e + ((w - w0) >> 1), x: Math.round(Math.max(4, Math.min(innerWidth - w * u - 4, x)) * d) / d, y: Math.round(Math.max(4, Math.min(innerHeight - h * u - 4, y)) * d) / d };
    }
    function draw(now) {
      if (!UI.ready()) return; if (!spot || now - spotAt > 200) { spot = place(); spotAt = now; } const { u, w, h, e, ex, x, y } = spot;
      if (lit && now > litTill) lit = null; const dn = held1 || lit, mouse = UI.by.mouse, s = [u, w, h, x, y, up, what, !!line, UI.dev.sig, at && at.k, mouse, mouse && over && over.k, dn && dn.k].join('|'); if (s === sig) return; sig = s;
      el.style.display = 'block'; el.style.left = x + 'px'; el.style.top = y + 'px'; pk.size(w, h, u); if (up) { pk.button(0, 0, w, h); pk.display({ x: 3, y: 3, w: w - 6, h: h - 6 }); }
      for (const q of rows.flat()) {
        const b = { x: q.x + ex, y: q.y + e, w: q.w, h: q.h }, down = !!dn && dn.k === q.k, f = down ? 1 : 0, g = act[q.k] ? UI.dev.sign(q.k, '', 'type') : null, ty = b.y + ((q.h - 8) >> 1) + f; pk.button(b.x, b.y, b.w, b.h, q.k === 'Enter', down);
        const sh = q.k === 'Enter' ? UI.COL.greenDark : UI.COL.black, words = q.k === 'Backspace' ? 11 : UI.long(q.word || q.k, UI.slim()), n = (g ? g.w + 4 : 0) + words; let tx = b.x + ((q.w - n - (g ? 0 : 1)) >> 1);
        if (g) { UI.dev.draw(pk, g, tx, b.y + ((q.h - 11) >> 1), false, false); tx += g.w + 4; }
        if (q.k === 'Backspace') pk.icon('less', tx, ty, UI.COL.white, sh); else pk.text(q.word || q.k, tx, ty, UI.COL.white, UI.slim(), sh);
        if (up && !mouse && at && at.k === q.k) pk.ring(b); else if (mouse && over && over.k === q.k) pk.hover(b);
      }
    }
    // by a tap or a click
    const under1 = e => { const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / spot.u - spot.ex, y = (e.clientY - r.top) / spot.u - spot.e; return rows.flat().find(q => x >= q.x - .5 && x < q.x + q.w + .5 && y >= q.y - .5 && y < q.y + q.h + .5) || null; };
    el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (e.button || !spot) return; held1 = under1(e); });
    el.addEventListener('pointerup', e => { e.stopPropagation(); const q = held1; held1 = null; const o = q && under1(e); if (o && o.k === q.k) { if (up && q.k !== 'Tab') set(q); press(q); } });
    el.addEventListener('pointermove', e => { e.stopPropagation(); if (spot) over = e.pointerType === 'touch' ? null : under1(e); });
    el.addEventListener('pointerleave', () => { over = held1 = null; }); el.addEventListener('pointercancel', () => { held1 = null; });
    for (const ev of ['click', 'contextmenu']) el.addEventListener(ev, e => { e.stopPropagation(); e.preventDefault(); });
    // (a real key pressed while it is up: it goes (UI.dev), and an arrow, meant for its mark, not on to the game, where up and down end a name)
    addEventListener('keydown', e => { if (up && /^Arrow/.test(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    return {
      // each picture: whether it is wanted, and by which of the game's boxes
      look(now) {
        const was1 = up, l = window.stuntsLine || null, f = window.stuntsFilebox || '', w = !typing() || document.querySelector('dialog[open], #setup, #rsask.on') ? '' : f === 'save' ? l ? 'save' : what === 'save' ? 'save' : '' : f ? 'load' : l ? 'name' : '';
        if (w !== what || l !== line) { if (w !== what) { gone = w === 'load'; sent = now - 300; } what = w; line = l; begun = false; spot = null; if (w) first(); }
        const on = !!w && pads(); up = on && !gone; if (up !== was1) { was = null; spot = null; rep = 0; if (on) first(); }
        if (!on || w === 'save' && !l) { if (sig) { sig = ''; el.style.display = 'none'; over = held1 = null; } if (!on) was = null; return; }
        draw(now);
      },
      // the pad's: true, it has it. (a button down as it comes up, the one that opened the box, is none pressed on it)
      pad(now, d, bs) {
        if (!what || !pads()) return false; const b = i => !!(bs[i] && bs[i].pressed), n = Object.assign({ a: b(0), b: b(1), x: b(2), y: b(3), m: b(9) }, d), p = was || { l: 1, r: 1, u: 1, d: 1, a: 1, b: 1, x: 1, y: 1, m: 1 }, hit = q => n[q] && !p[q]; was = n;
        if (hit('y')) { press({ k: 'Tab' }); was = n; return true; } if (!up) return false;
        const go = 'lrudx'.split('').find(q => n[q]); if (!go) rep = 0; else if (hit(go)) rep = now + 400; const again = !!go && !hit(go) && rep && now >= rep; if (again) rep = now + 110;
        const q = again ? go : 'lrudx'.split('').find(hit); if (q === 'x') press({ k: 'Backspace' }); else if (q) step(q === 'l' ? -1 : q === 'r' ? 1 : 0, q === 'u' ? -1 : q === 'd' ? 1 : 0);
        if (hit('a')) press(at); else if (hit('b')) press({ k: 'Escape' }); else if (hit('m')) press({ k: 'Enter' }); return true;
      },
    };
  })();

  // ---- the Replay Menu's Re-Start Driving picked by touch (its rows are small, next to Continue Driving): asked first; the game
  // waits meanwhile (worker.js, show_dialog). (Enter cancels too: it is what picked it by mistake)
  (() => {
    if (typeof ogI === 'undefined' || ogI.length < 8) return;
    let asked = 0;   // (picked by touch: with a keyboard or mouse, and in the desktop app, as the original)
    addEventListener('pointerdown', e => { touched = e.pointerType === 'touch'; }, true);
    addEventListener('keydown', () => { touched = false; }, true);
    setInterval(async () => {
      const a = Atomics.load(ogI, 5);
      if (a === asked || a === Atomics.load(ogI, 6)) return;
      asked = a;
      const v = !touched || await ask.put('Restart?', 'The race you are in ends, and starts again from the line.', 'Restart') !== false;   // (not by touch, or no letters yet: as the original)
      Atomics.store(ogI, 7, v ? 1 : 0); Atomics.store(ogI, 6, a); Atomics.notify(ogI, 6);
    }, 50);
  })();

  // ---- the page's other buttons: your files, on the Options screen of a phone (it has no F6)
  {
    const a = UI.option('filesbtn', 'Files', 'Your saved replays and tracks (F6)', 2, () => files.show());
    const loop = () => { requestAnimationFrame(loop); a.place(!!window.stuntsOptions && !document.getElementById('setup') && fingers()); }; requestAnimationFrame(loop);
  }

  // ---- the track editor: its title, right above the box of pieces, as two tabs in its place, Track and Terrain, the one shown
  // lit. The game has the terrain's pieces (water, hills, slopes) under a secret key, Shift+F1, and its ten pages of track pieces
  // under F1 to F10; Track goes back to the page it was on. Which is shown the game's own bar under the pieces says: as wide
  // as the box for the terrain, else a tenth of it at the page's place
  {
    const PX = 217, PY = 3, PW = 103, PH = 23, SPLIT = 45, WHITE = 0xFFFFFF, GREY = 0xAAAAAA, DARK = 0x555555;   // (the title's plate in the game's picture; the first tab's width, a dot of black, the second)
    const box = UI.inlay('edtabs'); let page = 1, busy = false, was = 1; box.el.setAttribute('role', 'tablist');
    const press = async (code, shift) => { if (shift) { send('ShiftLeft', true); await sleep(60); } send(code, true); await sleep(90); send(code, false); if (shift) { await sleep(60); send('ShiftLeft', false); } };   // (straight to the game, past the page's own keys)
    const go = async terrain => { if (busy || window.stuntsBox || window.stuntsFilebox || (shown() === 0) === terrain) return; busy = true; try { await (terrain ? press('F1', true) : press('F' + page)); } finally { busy = false; } };
    const tabs = [['Track', 0, SPLIT, 'The pieces of road (the game\'s F1 to F10)'], ['Terrain', SPLIT + 1, PW - SPLIT - 1, 'Water, hills and slopes (the game\'s Shift+F1)']].map(([word, x, w, tip], i) => { const b = box.button(word, tip, () => go(i === 1)); b.el.setAttribute('role', 'tab'); b.lay(x / PW, w / PW); return { word, x, w, b }; });
    const at = (x, y) => rgb[scr[y * 320 + x]] & 0xFFFFFF;
    // (the title there, whole: no message of the game's over it, no other screen yet)
    const title = () => { for (let x = PX + 4; x < PX + PW - 4; x += 3) if (at(x, PY) !== WHITE || at(x, PY + 4) !== GREY || at(x, PY + PH - 4) !== GREY || at(x, PY + PH - 1) !== DARK) return false; return at(PX, PY + 9) === WHITE && at(PX + PW - 1, PY + 9) === DARK; };
    function shown() { let a = 221; while (a < 316 && at(a, 136) !== WHITE) a++; let b = a; while (b < 316 && at(b, 136) === WHITE) b++; return b - a > 60 ? 0 : b > a ? Math.max(1, Math.min(10, Math.round((a - 221) / 9.4) + 1)) : -1; }   // (0 the terrain, 1..10 a page of road; -1: can't be said)
    // with a pad, its buttons for all this: a line of signs in the black under the box of pieces (the game's own line there, a piece's name, ends before it; if one
    // does not, none are shown), or, where that is too small to read, under one another in the black beside the picture; else left out
    const bar = UI.sheet(); let drawn = '', spot = null; bar.cv.id = 'edpad'; bar.cv.style.cssText += '; position: fixed; z-index: 4; display: none; pointer-events: auto; touch-action: none'; document.body.appendChild(bar.cv);
    // (Check is a button too, for the mouse and a finger: spot, where it stands in the line)
    const onSpot = e => { const b = bar.cv.getBoundingClientRect(), x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height; return !!spot && x >= spot[0] && x <= spot[1] && y >= spot[2] && y <= spot[3]; };
    bar.cv.addEventListener('pointermove', e => { bar.cv.style.cursor = onSpot(e) ? 'pointer' : ''; });
    let hitAt = -1e4;   // (the second click of two would shut the answer to the first)
    for (const t of ['pointerdown', 'mousedown', 'touchstart', 'touchend', 'click']) bar.cv.addEventListener(t, e => { e.stopPropagation(); if (t === 'click' && onSpot(e) && !window.stuntsBox && performance.now() - hitAt > 700) { hitAt = performance.now(); tap('KeyC'); } }, { passive: true });
    function signs(on) {   // (on: 1 the terrain shown, 0 the road; -1 none)
      let free = on >= 0 && !window.stuntsBox && !window.stuntsFilebox && !document.querySelector('dialog[open]'); if (free) for (let y = 192; free && y < 200; y++) for (let x = PX; x < PX + PW; x++) if (at(x, y)) { free = false; break; }
      if (!free) { if (drawn) { drawn = ''; bar.cv.style.display = 'none'; } return; }
      const a = window.stuntsEditorAt, there = !!a && mem[a + ED_SIDE] === 1, r = document.getElementById('screen').getBoundingClientRect(), pad = UI.dev.kind === 'pad', tapped = !pad && fingers(), k = [on, there, UI.dev.sig, tapped, r.left, r.top, r.width, r.height, innerWidth, devicePixelRatio].join(); if (k === drawn) return; drawn = k;
      const f = UI.slim(), l = (pad ? [[['Space'], there ? 'Map' : 'Pieces', 'Pieces'], [['NumpadSubtract', 'NumpadAdd'], 'Page', 'Page'], [['Terrain'], on ? 'Track' : 'Terrain', 'Terrain'], [['KeyC'], 'Check', 'Check']] : [[['KeyC'], 'Check track', 'Check track']]).map(([c, word, most]) => { const s = tapped ? [] : UI.dev.signs(c, ['C'], 'ed'), w = s.reduce((n, q) => n + q.w + 1, tapped ? 0 : 2); return { s, word, w, all: w + UI.long(most, f) + 1 }; });   // (room for the longer word: nothing moves as it changes)
      let line; const W = l.reduce((n, q) => n + q.all + 7, -7), H = l.length * 14 - 3, w = Math.max(...l.map(q => q.all)), side = innerWidth - r.right, in1 = PW * r.width / 320; line = UI.dots(v => W * v <= in1 && 11 * v <= r.height * .045, 1.25, 4); const col = line ? null : UI.dots(v => w * v <= side - 14, 1.25, 2), room = innerHeight - r.bottom, low = !line && !col && room >= 30 ? UI.dots(v => W * v <= innerWidth - 24 && 11 * v <= Math.min(34, room - 14), 1.25, 4) : null;   // (low: a phone held upright, the black below the picture)
      if (low) line = low;
      if (!line && !col) { bar.cv.style.display = 'none'; spot = null; return; }
      const u = (line || col)[0], X = r.left + PX * r.width / 320, e = bar.cv.style; bar.size(line ? W : w, line ? 11 : H, u); let x = 0, y = 0;
      for (const q of l) { let z = x; for (const s of q.s) { UI.dev.draw(bar, s, z, y); z += s.w + 1; } bar.text(q.word, x + q.w, y + 2, UI.COL.teal, f); spot = line ? [x / W, 1, 0, 1] : [0, 1, y / H, 1]; if (line) x += q.all + 7; else y += 14; }
      e.left = Math.round(low ? (innerWidth - W * u) / 2 : line ? X : r.right + 8) + 'px'; e.top = Math.round(low ? r.bottom + 12 : line ? r.top + r.height * .975 - 5.5 * u : r.top + r.height * .16) + 'px'; e.display = 'block';
    }
    const loop = () => {
      requestAnimationFrame(loop); if (!window.stuntsEditor || !UI.ready() || document.getElementById('setup') || !title()) { box.hide(); signs(-1); return; }
      let p = shown(); if (p > 0) page = p; if (p < 0) p = was; was = p; const on = p === 0 ? 1 : 0; signs(on);
      box.at(PX, PY, PW, PH, on, (fill, put) => {
        fill(0, 0, PW, PH, '#000');
        tabs.forEach((t, i) => {
          const lit = on === i, [face, hi, lo] = lit ? ['#00aa00', '#55ff55', '#005500'] : ['#aaaaaa', '#ffffff', '#555555']; t.b.el.setAttribute('aria-selected', String(lit));
          fill(t.x, 0, t.w, PH, face); for (let k = 0; k < 3; k++) { fill(t.x, k, t.w - k, 1, hi); fill(t.x + k, 0, 1, PH - k, hi); } for (let k = 0; k < 3; k++) { fill(t.x + k + 1, PH - 1 - k, t.w - k - 1, 1, lo); fill(t.x + t.w - 1 - k, k + 1, 1, PH - k - 1, lo); }
          put(t.word, t.x + t.w / 2, PH / 2, lit ? '#fff' : '#000', 0.8);   // (the letters four fifths of the game's)
          if (t.b.lit) { const c = t.b.over ? '#ffff55' : '#ff5555'; fill(t.x, 0, t.w, 1, c); fill(t.x, PH - 1, t.w, 1, c); fill(t.x, 0, 1, PH, c); fill(t.x + t.w - 1, 0, 1, PH, c); }
        });
      });
    }; requestAnimationFrame(loop);
  }

  // ---- speed and gear while racing without the dashboard
  const hud = document.createElement('div');
  hud.style.cssText = 'position:fixed;pointer-events:none;color:#fff;font:700 16px ui-monospace,Menlo,monospace;text-shadow:0 0 3px #000,1px 1px 0 #000,-1px -1px 0 #000;text-align:right;z-index:5;display:none';
  document.body.appendChild(hud);
  const screenCanvas = document.getElementById('screen');
  function drawHud() {
    const show = view && view.raceView && performance.now() - (view.lastFrame || 0) < 400 && !r8(S.dashb_toggle) && r8(S.game_replay_mode) === 0;   // (driving: not over a replay's panel)
    if (!show) { if (hud.style.display !== 'none') hud.style.display = 'none'; return; }
    const rc = screenCanvas.getBoundingClientRect(), h = rc.height;
    const mph = Math.round(r16(PS + cs(0x2c)) / 256), gear = r8(PS + cs(0xbe)), auto = r8(PS + cs(0xcc));
    hud.style.display = 'block';
    hud.style.right = (innerWidth - rc.right + h * 0.03) + 'px'; hud.style.bottom = (innerHeight - rc.bottom + h * 0.03) + 'px';
    hud.style.fontSize = Math.round(h * 0.055) + 'px';
    hud.innerHTML = mph + '<span style="font-size:.5em"> mph</span><br><span style="font-size:.55em">' + (auto ? 'A ' : '') + 'gear ' + gear + '</span>';
  }

  // (the speed is now drawn by the game in its clock's font: hires-capture.js; this page readout only with ?pagehud)
  const PAGE_HUD = /[?&]pagehud/.test(location.search);
  function tick(now) { try { pollPad(now); if (PAGE_HUD) drawHud(); } catch (e) { console.error(e); } requestAnimationFrame(tick); }
  requestAnimationFrame(tick);
  // ---- the track menu: an Import / Export button at its top right, and the box it opens, in the look of the Effects menu
  // (fx.js), drawn with the page's kit (ui.js). Two pages. Export: the track on screen, its map, its code (its .TRK file
  // made short, in base64) to copy, or the file itself; a track of your own deleted. Import: a code pasted in, seen as a map
  // before it is added, or files; they become tracks of yours (as a dropped file does), and the new one is put on the menu.
  // A black display says what each thing does, and after each deed whether it was done. Worked with the mouse, a finger, the
  // keys (arrows, Tab, Enter, Esc, Page Up and Down) or a gamepad (d-pad, A, B, its shoulder buttons); I or the gamepad's Y opens it. The text boxes are real
  // ones, over the picture, their letters the game's (StuntsUI.face)
  {
    const UI = StuntsUI, { COL, ICON, long, lines } = UI, WH = COL.white, YEL = COL.yellow;
    const css = document.createElement('style');
    css.textContent = `
      /* (at the right, half way up; upright screens: along the bottom. No dark over the rest: the track is there to be seen) */
      #trkio { border: 0; padding: 0; background: transparent; overflow: hidden auto; scrollbar-width: none; cursor: auto; outline: 0; max-width: 100vw; max-height: calc(100dvh - 4px);
        margin: auto max(calc(var(--u) * 6), env(safe-area-inset-right)) auto auto; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; }
      #trkio.tall { margin: auto auto max(6px, env(safe-area-inset-bottom)); }
      #trkio::backdrop { background: transparent; }
      #trkio .in { position: relative; }
      #trkio [hidden] { display: none; }
      #trkio button { position: absolute; padding: 0; border: 0; background: none; outline: 0; cursor: pointer; touch-action: manipulation; }
      #trkio textarea, #trkio .in > input { position: absolute; box-sizing: border-box; margin: 0; border: 0; border-radius: 0; outline: 0; background: transparent; resize: none; overflow: hidden auto; scrollbar-width: none;
        padding: 0 calc(var(--u) * 5); font: calc(var(--u) * 8)/calc(var(--u) * 10) stunts-slim, ui-monospace, Menlo, monospace; letter-spacing: 0; color: ${COL.teal}; caret-color: ${YEL};
        touch-action: manipulation; user-select: text; -webkit-user-select: text; -webkit-text-size-adjust: none; text-size-adjust: none; }
      #trkio textarea { word-break: break-all; clip-path: inset(0 0 var(--u) 0); }
      #trkio #trkout { left: 0; top: 0; width: 1px; height: 1px; clip-path: inset(50%); }
      #trkio .in > input { text-transform: uppercase; color: ${YEL}; }
      #trkio ::placeholder { color: ${COL.tealDim}; opacity: 1; text-transform: none; }
      #trkio ::selection { background: ${COL.blue}; color: ${WH}; }
      #trkask { position: absolute; inset: 0; }
      #trkio.only .in { visibility: hidden; } #trkio.only #trkask { visibility: visible; }
      #trkio.asked .in > textarea, #trkio.asked .in > input { opacity: .5; }
      #trkask canvas { position: absolute !important; }
      #trkmsg { position: absolute; left: 0; top: 0; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); margin: 0; }`;
    document.head.appendChild(css);
    const opener = UI.opener('trkbtn', 'Share', 'swap', 'Share, import or export (I)', 'KeyI', 'Share'), bin = UI.opener('trkbin', '', 'bin', 'Delete this track', '', 'Delete this track'); bin.away = () => bin.el.style.display === 'none';   // (bin: for a track of your own on the menu)
    const dlg = document.createElement('dialog'); dlg.id = 'trkio'; dlg.setAttribute('aria-label', 'Share tracks');
    dlg.innerHTML = `<div class="in"><div role="tablist"><button id="trktab0" type="button" role="tab" aria-label="Send this track"></button><button id="trktab1" type="button" role="tab" aria-label="Add a track"></button></div>
      <textarea id="trkout" readonly tabindex="-1" spellcheck="false" aria-label="The message with this track in it"></textarea><button id="trkcopy" type="button">Copy</button><button id="trkdl" type="button">Save file</button>
      <textarea id="trkin" placeholder="Paste here" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" aria-label="Paste your friend's message here"></textarea><button id="trkpaste" type="button">Paste</button><button id="trkup" type="button">Open file</button>
      <input id="trknm" type="text" maxlength="8" spellcheck="false" autocomplete="off" autocapitalize="characters" autocorrect="off" enterkeyhint="done" aria-label="Its name, up to 8 letters and numbers"><button id="trkadd" type="button">Add</button><button id="trkback" type="button">Cancel</button>
      <button id="trkx" type="button">Close</button><p id="trkmsg" role="status"></p>
      <div id="trkask" role="alertdialog" hidden><button id="trkno" type="button">Cancel</button><button id="trkyes" type="button"></button></div></div>
      <input type="file" id="trkfile" accept=".trk,.TRK" multiple hidden>`;
    document.body.appendChild(dlg);
    const $ = id => dlg.querySelector('#' + id), art = UI.sheet(), over = UI.sheet(), c = art.c, coarse = matchMedia('(pointer: coarse)');
    dlg.firstChild.prepend(art.cv); $('trkask').prepend(over.cv);
    for (const b of dlg.querySelectorAll('button')) { if (b.textContent) b.setAttribute('aria-label', b.textContent); b.textContent = ''; }   // (their words are drawn)
    if (coarse.matches) $('trkfile').removeAttribute('accept');   // (a phone's own list of files may not know the ending, and then offers none; each file is checked all the same)
    // (none of the box's clicks reach the game's mouse)
    for (const ev of ['pointerdown', 'pointerup', 'pointermove', 'click']) dlg.addEventListener(ev, e => e.stopPropagation());

    // ---- a track as a code: "ST1." and the file deflated, in URL-safe base64 (a track is mostly empty squares: some
    // 200 characters instead of 2,400). Plain base64 or hex of the file are read too.
    const toB64 = d => { let s = ''; for (const b of d) s += String.fromCharCode(b); return btoa(s); };
    function current() {
      let n = ''; for (let i = 0; i < 8; i++) { const c = r8(S.gameconfig + 13 + i); if (!c) break; n += String.fromCharCode(c); }
      // (the track as the game holds it: its file read into one block, the pieces' map then the terrain's)
      const fp = s => (r16(S[s] + 2) << 4) + r16(S[s]), a = fp('td14_elem_map_main');
      const d = a > 0 && fp('td15_terr_map_main') - a === TRK / 2 && a + TRK <= mem.length ? mem.slice(a, a + TRK) : null;
      return { name: n.toUpperCase(), data: d };
    }
    const pipe = async (d, s) => new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(s)).arrayBuffer());
    async function encode(d) {
      if (typeof CompressionStream === 'undefined') return toB64(d);
      return 'ST1.' + toB64(await pipe(d, new CompressionStream('deflate-raw'))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    async function decode(t) {
      t = t.replace(/\s+/g, '');
      if (/^ST1\./i.test(t)) {
        // (read no further than a track's size: a code made to inflate hugely stops there)
        try { let b = t.slice(4).replace(/-/g, '+').replace(/_/g, '/'); while (b.length % 4) b += '=';
          const rd = new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = []; let n = 0;
          for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; if (n > TRK) { rd.cancel().catch(() => {}); return null; } }
          const out = new Uint8Array(n); let o = 0; for (const v of parts) { out.set(v, o); o += v.length; } return out; } catch (_) { return null; }
      }
      if (/^[0-9a-fA-F]+$/.test(t) && t.length === TRK * 2) return Uint8Array.from(t.match(/../g), h => parseInt(h, 16));
      try { return Uint8Array.from(atob(t), c => c.charCodeAt(0)); } catch (_) { return null; }
    }

    // ---- the track's map, from its own bytes: 30 x 30 squares of ground, and on them the pieces, each a line from where it is
    // driven into to where it is left, as the game's own list of pieces has it (trkObjectList; restunts' TRKOBJINFO)
    // (the sides a piece names, by its size: 0 one square, 1 two high, 2 two wide, 3 two by two; in squares from its top left)
    const SIDE = [{ 1: [.5, 1], 2: [.5, 0], 3: [1, .5], 4: [0, .5] }, { 1: [.5, 2], 11: [.5, 0] }, { 4: [0, .5], 8: [2, .5] }, { 1: [.5, 2], 5: [1.5, 2], 4: [0, 1.5], 6: [0, .5], 11: [.5, 0], 12: [1.5, 0], 8: [2, 1.5], 9: [2, .5] }];
    const Q = 3, MAP = 30 * Q, LAND = ['#2f7c2a', '#338230'], SEA = '#2a5cc8', HIGH = '#79c766', SLOPE = '#549f48';
    const piece = e => { const a = S.trkObjectList + e * 14, q = r16(a), n = q ? r8(q) : 0; return { n: n > 2 ? 0 : n, size: r8(a + 11) & 3, kind: r8(a + 12), surf: r8(a + 9), way: k => [1, 2, 3, 4].map(i => r8(q + k * 14 + i)) }; };
    function chart(d) {   // its picture, and a few words on it
      const p = UI.sheet(), roads = [], at = []; let n = 0, stunts = 0, pipes = 0; p.size(MAP, MAP, 1);
      const dot = (x, y, col, w = 1, h = 1) => p.box(x, y, w, h, col);
      for (let y = 0; y < 30; y++) for (let x = 0; x < 30; x++) {   // (the ground: its rows from the bottom up)
        const t = d[901 + (29 - y) * 30 + x], X = x * Q, Y = y * Q;
        dot(X, Y, t === 1 ? SEA : t === 6 ? HIGH : t > 6 ? SLOPE : LAND[(x + y) & 1], Q, Q);
        if (t > 1 && t < 6) for (let j = 0; j < Q; j++) for (let i = 0; i < Q; i++) if ([i + j < Q - 1, i > j, i + j > Q - 1, i < j][t - 2] || (t & 1 ? i === j : i + j === Q - 1)) dot(X + i, Y + j, SEA);   // (a shore: half of it water. Which half as the 3D track has it: the lakes had horns here)
      }
      for (let y = 0; y < 30; y++) for (let x = 0; x < 30; x++) {
        const e = d[y * 30 + x]; if (!e || e >= 0xFD) continue;
        const o = piece(e), X = x * Q, Y = (y - (o.size & 1)) * Q;
        if (!o.n) { if (e > 0x96) at.push([x * Q, y * Q, o.kind >= 0x47]); continue; }   // (a tree or a house)
        n++; const wild = o.kind >= 0x1b && o.kind !== 0x1c && o.kind !== 0x22; if (o.kind === 0x1d) pipes++; else if (wild && o.kind !== 0x1e && o.kind !== 0x1f) stunts++;   // (loops, pipes, corkscrews, slaloms; a pipe by its two ends)
        for (let k = o.n - 1; k >= 0; k--) {
          const [a, b, s, t] = o.way(k), A = SIDE[o.size][a], B = SIDE[o.size][b]; if (!A || !B) continue;
          const up = A[1] % 1 === 0, vp = B[1] % 1 === 0, m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];   // (into and out of it up or down the map, or along it)
          const C1 = up !== vp ? up ? [A[0], B[1]] : [B[0], A[1]] : up ? [A[0], m[1]] : [m[0], A[1]], C2 = up !== vp ? C1 : up ? [B[0], m[1]] : [m[0], B[1]];
          const mw = (o.size & 2 ? 2 : 1) * Q - 1, mh = (o.size & 1 ? 2 : 1) * Q - 1, line = [];
          for (let i = 0; i <= 24; i++) { const f = i / 24, g = 1 - f, v = j => Math.floor((g * g * g * A[j] + 3 * g * g * f * C1[j] + 3 * g * f * f * C2[j] + f * f * f * B[j]) * Q); line.push([X + Math.min(mw, v(0)), Y + Math.min(mh, v(1))]); }
          roads.push({ line, high: s === 1 || t === 1, col: wild ? YEL : o.surf === 1 ? '#c98d4c' : o.surf === 2 ? '#b0f0ff' : s === 1 || t === 1 ? WH : '#d2d2d2', gate: !k && (o.kind === 0) ? [X, Y, up] : null, loop: o.kind === 0x1b ? [X, Y, o.size] : null });
        }
      }
      for (const [x, y, tree] of at) if (tree) { dot(x + 1, y + 1, '#123f10'); dot(x + 1, y, '#1c5a18'); } else { dot(x, y + 1, '#7a3c28', 2, 1); dot(x, y, '#e8b890', 2, 1); }
      roads.sort((a, b) => a.high - b.high);
      for (const r of roads) { const l = r.high ? 2 : 1; for (const [x, y] of r.line) for (let i = 1; i <= l; i++) dot(x + 1, y + i, '#1a4a18'); for (const [x, y] of r.line) dot(x, y, r.col); }   // (raised: a longer shadow)
      for (const r of roads) if (r.loop) { const [x, y, z] = r.loop, u = x + (z === 2 ? 3 : 1), v = y + (z === 1 ? 3 : 1); dot(u - 1, v - 2, YEL, 3, 1); dot(u - 1, v + 2, YEL, 3, 1); dot(u - 2, v - 1, YEL, 1, 3); dot(u + 2, v - 1, YEL, 1, 3); }
      for (const r of roads) if (r.gate) { const [x, y, up] = r.gate; if (up) dot(x, y + 1, COL.red, 3, 1); else dot(x + 1, y, COL.red, 1, 3); }   // (where the race starts: a red bar across)
      return { cv: p.cv, land: ['Desert', 'Tropics', 'Alpine', 'City', 'Country'][d[900]] || '', n, stunts: stunts + Math.ceil(pipes / 2) };
    }

    // ---- where things stand, in dots; u: a dot's size on the page ----
    // tall: as the Effects menu; wide: a phone on its side, the map beside all the rest. t: a finger's width, in dots
    let u = 2, L = null, lastW = 0;
    // what each page has: Send; Add, first a message pasted or a file opened, then, a track in hand, its name and Add
    const SETS = [['trkcopy', 'trkdl'], ['trkpaste', 'trkup', 'trkin'], ['trknm', 'trkadd', 'trkback']], WORDS = ['Send', 'Add'], now = () => SETS[page ? got.d ? 2 : 1 : 0];
    function layout(t, side) {
      const W = side ? 260 : 204, X = side ? 5 : 7, w = W - 2 * X, l = { side, w: W, b: {} }, b = l.b, h = Math.max(16, t); let y = side ? 5 : 6;
      if (!side) { l.title = { x: X, y, w, h: 13 }; y += 17; }
      const th = Math.max(side ? 28 : 29, t), cw = side ? Math.max(20, t) + 2 : 0, tw = Math.floor((w - cw - 2) / 2);
      b.trktab0 = { x: X, y, w: tw, h: th }; b.trktab1 = { x: X + tw + 2, y, w: tw, h: th }; if (side) b.trkx = { x: X + w - cw + 2, y, w: cw - 2, h: th }; y += th + 4;
      const x0 = X + 3, m = MAP + 2, py = y + 3, rx = x0 + m + 4, rw = X + w - 3 - rx, end = py + m;   // (the map, and the column beside it)
      l.body = { x: X, y, w, h: end + 3 - y }; l.map = b.trkin = { x: x0, y: py, w: m, h: m }; l.say = { x: rx + 1, y: py + 1, w: rw - 1 };   // (say: the track's name and what it is)
      const at = (id, y, h) => { b[id] = { x: rx, y, w: rw, h }; }, r = Math.min(h, 25), a = Math.max(20, r), top = py + ((m - 2 * a - 16) >> 1);
      at('trkdl', end - h, h); at('trkcopy', end - 2 * h - 3, h); at('trkpaste', top, a); l.or = top + a + 4; at('trkup', top + a + 16, a);
      at('trknm', py + 11, r); at('trkadd', py + 11 + r + 3, r); at('trkback', end - r, r);
      y = end + 3 + 4; const n = 2; l.lcd = { x: X, y, w, h: n * 10 + 5 }; l.n = n; y += l.lcd.h;
      if (!side) { y += 4; b.trkx = { x: X, y, w, h }; y += h + 7; } else y += 5;
      l.h = y; return l;
    }
    function fitBox() {
      const ww = innerWidth, wh = innerHeight, dpr = devicePixelRatio || 1, tall = ww < wh * 0.8, touch = coarse.matches; let best = null; lastW = ww;
      const fits = (px, sides) => v => {
        // (its width: as the Effects menu's; the wide one two thirds of the picture)
        const most = tall ? ww - 12 : v > (dpr > 1.5 ? 1.5 : 2) ? ww * 0.415 : Math.max(ww * 0.415, Math.min(ww - 16, 416));
        return sides.map(side => layout(Math.ceil(px / v), side)).find(l => l.w * v <= (l.side ? touch ? ww - 24 : ww * 0.66 : most) && l.h * v <= wh - (l.side ? 8 : 16));
      };
      // (the tall one, as the Effects menu stands, wherever its letters are large enough; else whichever is larger)
      for (const px of touch ? [40, 34, 30] : [0]) best = best || UI.dots(fits(px, [false]), dpr > 1.5 ? 1.6 : 2) || UI.dots(fits(px, [false, true]));
      if (!best) { const v = Math.max(1, Math.min(1.5, (ww - 12) / 204)); best = [v, layout(touch ? Math.ceil(34 / v) : 0, ww > 320 * v)]; }   // (no room for all of it: it scrolls)
      [u, L] = best; art.size(L.w, L.h, u); dlg.style.setProperty('--u', u + 'px'); dlg.classList.toggle('tall', tall);
      const set = (e, b) => { e.style.left = b.x * u + 'px'; e.style.top = b.y * u + 'px'; e.style.width = b.w * u + 'px'; e.style.height = b.h * u + 'px'; };
      for (const id in L.b) { const b = L.b[id]; set($(id), id === 'trkin' ? { ...b, y: b.y + 5, h: 81 } : b); }   // (the message's box: eight whole lines)
      L.set = set;
    }

    // ---- what it says ----
    let page = 0, cur = null, got = {}, map = null, seen = null, told = null, hot = null, down = null, busy = false;   // (cur: the track on the menu; got: what the code pasted in is; map: the picture up now; told: what became of the last deed)
    const mine = () => !!cur && !!cur.name && (load('stunts:' + cur.name + '.TRK') != null || !!saved[cur.name + '.TRK']), bare = v => v.toUpperCase().replace(/[^A-Z0-9_\-]/g, '').slice(0, 8);
    const HELP = {
      trktab0: 'Send this track to a friend.', trktab1: 'Add a track you were sent.',
      trkcopy: 'Copies it. Paste it in a message to a friend.', trkdl: 'A .TRK file, for any copy of Stunts.',
      trkpaste: 'Copy your friend\'s message first.', trkin: 'The whole message, as it was sent.', trkup: () => 'One .TRK file or more.' + (coarse.matches ? '' : ' Dropping them here works too.'),
      trknm: 'Type another name if you like.', trkadd: 'Puts it on your list.', trkback: 'Not this one.', trkx: 'Back to the track menu.',
    };
    // (ok: true done, false not, null neither; heard by screen readers too)
    function tell(ok, t) { told = { ok, t }; $('trkmsg').textContent = ''; $('trkmsg').textContent = t; draw(); }
    // ---- drawn ----
    const mapOf = d => { if (!seen || seen.d !== d) seen = { d, ...chart(d) }; return seen; };
    function draw() {
      if (!dlg.open || !L || !UI.ready()) return;
      const p = art, def = UI.wide(), sl = UI.slim(), b = L.b, at = document.activeElement && document.activeElement.id, ids = ['trktab0', 'trktab1', ...now(), 'trkx'];
      c.clearRect(0, 0, L.w, L.h); p.panel(0, 0, L.w, L.h); if (L.title) p.title(L.title, 'Share');
      WORDS.forEach((w, i) => p.tab(b['trktab' + i], w, i ? 'in' : 'out', page === i));
      p.sunk({ x: L.body.x - 1, y: L.body.y - 1, w: L.body.w + 2, h: L.body.h + 2 }, COL.plate);
      const d = page ? got.d : cur && cur.data; map = d ? mapOf(d) : null;
      p.display(L.map); if (map) c.drawImage(map.cv, L.map.x + 1, L.map.y + 1); else if (!page) lines('No track', 70, sl).forEach((s, i, a) => p.text(s, L.map.x + L.map.w / 2, L.map.y + 46 - a.length * 5 + i * 10, COL.tealDim, sl, 0, 'center'));
      const { x, y, w } = L.say, of = map ? [map.land + (L.side ? ', ' : ''), map.n + ' pieces' + (L.side ? ', ' : ''), map.stunts ? map.stunts + (map.stunts > 1 ? ' stunts' : ' stunt') : 'No stunts'] : [];
      if (!page) {
        p.text(cur && cur.name || 'No track', x, y, YEL, def, '#000');
        if (L.side) { if (map) p.text(of.join(''), x, y + 13, WH, sl, '#000'); } else of.forEach((s, i) => { if (y + 24 + i * 10 < b.trkcopy.y) p.text(s, x, y + 14 + i * 10, WH, sl, '#000'); });
      } else if (got.d) { p.text('Name', x, y, WH, sl, '#000'); p.display(b.trknm); } else p.text('or', x + w / 2, L.or, '#c8c8c8', sl, '#000', 'center');
      const dark = id => /^trk(in|nm)$/.test(id), but = (id, words, green) => p.press(b[id], words, { green, down: down === id });
      if (page && got.d) { but('trkadd', 'Add', true); but('trkback', 'Cancel'); } else if (page) { but('trkpaste', 'Paste', true); but('trkup', 'Open file'); }
      else { but('trkcopy', 'Copy', true); but('trkdl', 'Save file'); }
      but('trkx', L.side ? '' : 'Close', L.side); if (L.side) p.icon('cross', b.trkx.x + ((b.trkx.w - 8) >> 1), b.trkx.y + ((b.trkx.h - 8) >> 1), WH, COL.greenDark);
      if (UI.by.mouse) { if (hot && !ask.up && ids.includes(hot)) p.hover(b[hot], dark(hot) ? 1 : 2); } else if (ids.includes(at)) p.ring(b[at], dark(at) ? 1 : 2);   // (never both)
      // (the display: what became of the last deed, else what the thing chosen does and what is up with it)
      const q = L.lcd; p.display(q); let yy = q.y + 3;
      if (told) {
        if (told.ok != null) p.icon(told.ok ? 'tick' : 'cross', q.x + 5, yy + (told.ok ? 1 : 0), told.ok ? COL.greenLight : '#ff4040');
        const k = told.ok == null ? 5 : 18; for (const s of lines(told.t, q.w - k - 6, sl).slice(0, L.n)) { p.text(s, q.x + k, yy, told.ok ? COL.greenLight : YEL, sl); yy += 10; }
      } else {
        const id = hot && ids.includes(hot) ? hot : ids.includes(at) ? at : 'trktab' + page, h = HELP[id], n = page && (got.bad || id === 'trknm' || id === 'trkadd') ? note() : '';
        const a = lines(typeof h === 'function' ? h() : h, q.w - 11, sl).map(s => [s, COL.teal]).concat(n ? lines(n, q.w - 11, sl).map(s => [s, YEL]) : []);
        for (const [s, col] of n && a.length > L.n ? a.filter(v => v[1] === YEL).slice(0, L.n) : a.slice(0, L.n)) { p.text(s, q.x + 5, yy, col, sl); yy += 10; }
      }
      if (ask.up) { c.globalCompositeOperation = 'source-atop'; p.box(0, 0, L.w, L.h, 'rgba(0, 0, 0, .5)'); c.globalCompositeOperation = 'source-over'; }   // (a question over it: darker)
      dlg.classList.toggle('asked', ask.up);
      for (const i of [0, 1]) $('trktab' + i).setAttribute('aria-selected', page === i);
    }
    // (what is up with the code and the name, as they are typed)
    const note = () => { const n = bare($('trknm').value); return got.bad || (n && exists(n + '.TRK') ? 'You have ' + n + ' already. It asks before it takes its place.' : ''); };

    // ---- chosen ----
    const shown = () => { return ['trktab' + page, ...now(), 'trkx']; };
    const stage = () => { const on = now(); for (const q of SETS) for (const id of q) $(id).hidden = q !== on; };
    function turn(i, to) {
      page = i; told = null; if (!UI.by.mouse) hot = null; stage();
      $(to || 'trktab' + i).focus(); draw();
    }
    // (an arrow key or the d-pad: the nearest thing that way; off the end of the box, its other end)
    function move(dx, dy) {
      const id = document.activeElement.id, a = L.b[id] || L.b['trktab' + page], mid = b => [b.x + b.w / 2, b.y + b.h / 2]; let best = null, far = 1e9;
      const gap = (p, q, s, t) => Math.max(0, s - q, p - t);   // (how far apart two spans are: 0 where they overlap)
      for (const o of ['trktab0', 'trktab1', ...shown().slice(1)]) {
        if (o === id) continue; const b = L.b[o], along = dy ? (dy > 0 ? b.y - a.y - a.h : a.y - b.y - b.h) : dx > 0 ? b.x - a.x - a.w : a.x - b.x - b.w; if (along < -2) continue;
        const across = dy ? gap(a.x, a.x + a.w, b.x, b.x + b.w) : gap(a.y, a.y + a.h, b.y, b.y + b.h), [ax, ay] = mid(a), [bx, by] = mid(b), s = along + across * 3 + Math.abs(dy ? ax - bx : ay - by) * 0.2; if (dx && across) continue;
        if (s < far) { far = s; best = o; }
      }
      if (!best && dy) best = dy > 0 ? 'trktab' + page : 'trkx'; if (best) { if (/^trktab/.test(best) && dy) best = 'trktab' + page; $(best).focus(); }
    }
    const step = d => { const q = shown(), i = q.indexOf(document.activeElement.id); $(q[(i + d + q.length) % q.length]).focus(); };
    dlg.addEventListener('focusin', () => { told = null; if (!UI.by.mouse) hot = null; draw(); });
    dlg.addEventListener('focusout', () => { if (dlg.open) draw(); });
    dlg.addEventListener('pointermove', e => { const id = UI.by.mouse && (L.b[e.target.id] || ask.up && /^trk(no|yes)$/.test(e.target.id)) ? e.target.id : null; if (id === hot) return; hot = id; if (hot) told = null; draw(); ask.draw(); });
    dlg.addEventListener('pointerleave', () => { if (hot) { hot = null; draw(); ask.draw(); } });
    UI.by.change(() => { if (!UI.by.mouse) hot = null; draw(); ask.draw(); });
    dlg.addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (b) { down = b.id; draw(); ask.draw(); } });
    for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => { if (down) { down = null; draw(); ask.draw(); } }, true);

    // ---- the question over it, before anything is lost: answered yes (true) or no
    const ask = { up: false, words: [], yes: '', title: '', draw() {
      if (!ask.up || !L) return; const p = over, sl = UI.slim(), h = Math.max(16, coarse.matches ? Math.ceil(40 / u) : 0), W = 180, ls = ask.words.flatMap(w => lines(w, W - 24, sl)).slice(0, 5), lh = ls.length * 10 + 5, H = 6 + 13 + 4 + lh + 4 + h + 7, x = (L.w - W) >> 1, y = Math.max(2, (L.h - H) >> 1);
      p.size(W, H, u); p.cv.style.left = x * u + 'px'; p.cv.style.top = y * u + 'px'; p.panel(0, 0, W, H); p.title({ x: 7, y: 6, w: W - 14, h: 13 }, ask.title);
      const q = { x: 7, y: 23, w: W - 14, h: lh }; p.display(q); ls.forEach((s, i) => p.text(s, 12, 26 + i * 10, YEL, sl));
      const at = document.activeElement.id, no = { x: 7, y: 27 + lh, w: 70, h }, yes = { x: W - 77, y: 27 + lh, w: 70, h };
      const m = UI.by.mouse; p.press(no, 'Cancel', { down: down === 'trkno', focus: !m && at === 'trkno' }); p.press(yes, ask.yes, { green: true, down: down === 'trkyes', focus: !m && at === 'trkyes' });
      if (m && hot === 'trkno') p.hover(no); if (m && hot === 'trkyes') p.hover(yes);
      L.set($('trkno'), { ...no, x: x + no.x, y: y + no.y }); L.set($('trkyes'), { ...yes, x: x + yes.x, y: y + yes.y });
    } };
    let answer = null;
    const question = (title, words, yes) => new Promise(res => {
      answer = res; Object.assign(ask, { up: true, title, words, yes }); $('trkyes').setAttribute('aria-label', yes); $('trkask').setAttribute('aria-label', title + ' ' + words.join(' ')); $('trkask').hidden = false; $('trkno').focus(); draw(); ask.draw();
    });
    const answered = v => { if (!ask.up) return; ask.up = false; $('trkask').hidden = true; draw(); const a = answer; answer = null; if (a) a(v); };
    $('trkask').addEventListener('focusin', () => ask.draw());
    $('trkno').addEventListener('click', () => answered(false));
    $('trkyes').addEventListener('click', () => answered(true));
    const names = l => l.map(n => n.replace(/\.TRK$/, '')).join(', ');
    const replaceAsk = l => question('Replace?', ['You already have ' + names(l) + '. The new one takes its place, and the old best times go.'], 'Replace');

    // ---- opened and closed ----
    const refresh = () => { cur = current(); $('trkout').value = ''; if (cur.data) encode(cur.data).then(v => { $('trkout').value = 'Stunts HD track ' + (cur.name ? cur.name + ' ' : '') + v; }); };
    function open(i = 0) {
      if (dlg.open || document.querySelector('dialog[open]')) return;
      refresh(); got = {}; $('trkin').value = ''; $('trknm').value = ''; busy = false; ask.up = false; $('trkask').hidden = true; down = null;
      UI.face(); fitBox(); letGo();
      dlg.showModal(); turn(i, i ? 'trkpaste' : 'trkcopy');
    }
    // (and with a pad: once its button is let go; held on, it was the game's next press)
    const letUp = async () => { for (let i = 0; i < 60 && [...(navigator.getGamepads ? navigator.getGamepads() : [])].some(g => g && g.connected && [0, 1, 9].some(b => g.buttons[b] && g.buttons[b].pressed)); i++) await sleep(50); await sleep(30); };
    const close = () => { if (dlg.open) dlg.close(); dlg.classList.remove('only'); };
    opener.el.addEventListener('click', () => { was = {}; dlg.classList.remove('only'); open(); });   // (was: the pad's A that pressed it is no press in here, padIn)
    dlg.addEventListener('close', () => answered(false));
    dlg.addEventListener('cancel', e => { e.preventDefault(); if (ask.up) answered(false); else close(); });
    addEventListener('resize', () => {
      if (!dlg.open) return; const e = document.activeElement;
      // (a phone's keyboard come up under a text box: nothing moved about, only the box typed in kept in sight)
      if (coarse.matches && innerWidth === lastW && /^(TEXTAREA|INPUT)$/.test(e.tagName)) { e.scrollIntoView({ block: 'center' }); return; }
      fitBox(); draw(); ask.draw();
    });
    // (the bin on the menu: the question at once, and the box shut again after it)
    bin.el.addEventListener('click', async () => { was = {}; dlg.classList.add('only'); open(); if (!dlg.open) return; await act.trkdel(); const t = told; if (!t || t.ok !== false) { await letUp(); close(); if (t && t.ok) say(t.t); } });
    // (a click beside it, on the track, closes it; not a text selection that began inside it and ended out there)
    let downOut = false; dlg.addEventListener('pointerdown', e => { downOut = e.target === dlg; });
    dlg.addEventListener('click', e => { const out = downOut; downOut = false; if (e.target === dlg && out && !ask.up) close(); });   // (forgotten each time, as in fx.js)

    // ---- the deeds ----
    const act = {
      trktab0: () => turn(0), trktab1: () => turn(1), trkx: close,
      async trkcopy() {
        const o = $('trkout'), done = () => tell(true, 'Copied. Paste it in a message to a friend.'); if (!o.value) return tell(false, 'There is no track here to copy.');
        try { await navigator.clipboard.writeText(o.value); return done(); } catch (_) {}
        // (a browser that won't: the older way; or it lies there marked, for the keys)
        o.focus(); o.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (_) {} if (ok || coarse.matches) { $('trkcopy').focus(); return ok ? done() : tell(false, 'This browser would not copy it. Save file works.'); }
        tell(null, 'Now press Ctrl+C, or Cmd+C on a Mac.');
      },
      trkdl() {
        if (!cur || !cur.data) return tell(false, 'There is no track here to save.');
        const a = document.createElement('a'), n = (cur.name || 'TRACK') + '.TRK'; a.href = URL.createObjectURL(new Blob([cur.data], { type: 'application/octet-stream' })); a.download = n; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000); tell(true, 'Saved as ' + n + ', with your other downloads.');
      },
      // only your own tracks (imported, dropped or saved in the game: kept in this browser), after asking
      async trkdel() {
        const f = cur && cur.name ? cur.name + '.TRK' : '', n = cur && cur.name;
        if (!mine()) return tell(false, 'Only your own tracks can be deleted. ' + (n ? n + ' came with the game.' : ''));
        const stock = !!window.stockNames && stockNames.has(f);
        if (!await question('Delete?', [n + ' and its best times will be gone.' + (stock ? ' The game\'s own ' + n + ' comes back.' : '')], 'Delete')) return tell(null, '');
        // (its high scores go with it; a stock track of the same name, hidden by yours, comes back)
        forget(f); const h = n + '.HIG'; if (load('stunts:' + h) != null || saved[h]) forget(h);
        pump();
        files.list();
        tell(true, stock ? 'Deleted. The game\'s own ' + n + ' is back.' : 'Deleted ' + n + '.'); follow(null);
      },
      async trkpaste() {
        let t = null; try { t = await navigator.clipboard.readText(); } catch (_) {}
        if (t == null) { $('trkin').focus(); return tell(null, UI.dev.kind === 'pad' ? 'A gamepad may not take what you copied: click or tap Paste.' : coarse.matches ? 'Hold a finger on the black box, then Paste.' : 'Now press Ctrl+V, or Cmd+V on a Mac.'); }
        if (!t.trim()) return tell(false, 'You have not copied anything yet.');
        $('trkin').value = t; await read(); if (got.bad) tell(false, got.bad);
      },
      async trkadd() {
        const n = bare($('trknm').value); await read();   // (the name as it was when Add was pressed: a key after it changes nothing)
        if (!got.d) { $('trkin').focus(); return tell(false, got.bad || 'First paste a message, or open a file.'); }
        if (!n) { $('trknm').focus(); return tell(false, 'It needs a name first.'); }
        await bring([new File([got.d], n + '.TRK')]);
      },
      trkback() { got = {}; $('trkin').value = ''; $('trknm').value = ''; stage(); $('trkpaste').focus(); draw(); },
      // (track files from the computer, checked as pasted codes are, added under their own names)
      trkup() { if (navigator.userActivation && !navigator.userActivation.isActive) return tell(null, 'A gamepad may not open files: click or tap it, or press Enter.'); $('trkfile').click(); },
    };
    for (const id in act) if ($(id)) $(id).addEventListener('click', () => { if (!busy) act[id](); });   // (trkdel: the bin's, on the menu)
    $('trkfile').addEventListener('change', () => { const l = [...$('trkfile').files]; $('trkfile').value = ''; if (l.length) bring(l); });
    // files in, however they came: asked first where a name is taken, then the new track is put on the menu
    async function bring(list) {
      if (busy || ask.up) return; busy = true;
      try {
        const r = await addFiles(list, replaceAsk, true), t = r.added.find(n => n.endsWith('.TRK')), nm = names(r.added), no = r.bad.length + (r.bad.length > 1 ? ' files are not tracks.' : ' file is not a track.');
        if (!dlg.open) return r.added.length ? say('Added ' + nm) : undefined;
        if (t) { got = {}; $('trkin').value = ''; $('trknm').value = ''; }
        stage(); $(r.added.length ? 'trkx' : now()[page && got.d ? 1 : 0]).focus();
        // (all well: the box is done with, and the track is on the menu)
        if (r.added.length && !r.full.length && !r.bare.length && !r.bad.length && r.kept) { await letUp(); close(); say(nm + ' added'); if (t) follow(t); return; }
        if (r.full.length) tell(false, 'No room for it: this browser\'s store is full.');
        else if (r.added.length) tell(true, 'Added ' + nm + '.' + (r.taken.length ? ' Your ' + names(r.taken) + ' is as it was.' : r.bare.length ? ' ' + r.bare.length + ' left out: its scenery is not in your copy.' : r.bad.length ? ' ' + no : !r.kept ? ' This browser keeps nothing: it is gone when you close the page.' : t ? ' It is on the menu now.' : ''));
        else if (r.bare.length) tell(false, 'Its scenery, ' + r.bare[0] + ', is not in your copy of the game.');
        else if (r.taken.length) tell(null, 'Nothing changed. Your ' + names(r.taken) + ' is as it was.');
        else tell(false, list.length > 1 ? 'None of these files is a track.' : 'That file is not a track of the game.');
        if (t) follow(t);
      } finally { busy = false; }
    }
    // the code, read as it comes in: its map up at once, and a name offered
    // (or a random track's, trkrnd.js: alone, or in the message its box sends; it has a name of its own)
    let nth = 0, offered = '';
    // (the code in a message: as it stands, or broken over lines by what sent it, and with words after it: its pieces put together until they are a track)
    async function pick(t) {
      const at = /ST1\./i.exec(t), l = at ? t.slice(at.index + 4).split(/\s+/).map(q => q.replace(/[^\w-]/g, '')).filter(Boolean).slice(0, 80) : []; let c = 'ST1.';
      for (const q of l) { c += q; const d = c.length < 24 ? null : await decode(c); if (d && d.length === TRK) return d; } return null;
    }
    async function read() {
      const t = $('trkin').value, n = ++nth, st = /ST1\./i.test(t), r = st || !window.StuntsTracks.random ? null : window.StuntsTracks.random(t), d = r ? r.data : t.trim() ? await (st ? pick(t) : decode(t)) : null; if (n !== nth) return;
      got = !t.trim() ? {} : !d || d.length !== TRK ? { bad: 'No track in that. Copy the whole message.' } : !validTrk(d) ? { bad: 'Not a track the game can drive on.' } : noScenery(d) ? { bad: 'Its scenery, ' + noScenery(d) + ', is not in your copy of the game.' } : { d };
      if ($('trknm').value === offered) $('trknm').value = '';   // (not a name you typed: this code's own)
      // (its own name came with it; with a number, where you have another of that name)
      const own = r ? r.name : ((/track ([A-Z0-9_\-]{1,8}) ST1\./i.exec(t) || [])[1] || '').toUpperCase();
      if (got.d && own && !$('trknm').value) { let n = own; for (let i = 2; exists(n + '.TRK'); i++) n = own.slice(0, 8 - String(i).length) + i; $('trknm').value = n; }
      if (got.d && !$('trknm').value) for (let i = 1; i < 100; i++) if (!exists('TRACK' + i + '.TRK')) { $('trknm').value = 'TRACK' + i; break; }
      offered = $('trknm').value; told = null; const had = $('trknm').hidden; stage(); if (got.d && had && page) $(coarse.matches ? 'trkadd' : 'trknm').focus(); draw();
    }
    $('trkin').addEventListener('input', read);
    $('trknm').addEventListener('input', e => { const q = $('trknm'), v = bare(q.value); if (!e.isComposing && v !== q.value.toUpperCase()) { const a = Math.max(0, q.selectionStart - (q.value.length - v.length)); q.value = v; q.setSelectionRange(a, a); } told = null; draw(); });
    $('trkout').addEventListener('copy', () => setTimeout(() => { if (document.activeElement === $('trkout')) { $('trkcopy').focus(); tell(true, 'Copied. Paste it in a message to a friend.'); } }));
    let fresh = false;   // (all of the name offered marked, to be typed over: again after the click that went in, which would leave the caret at its end)
    $('trknm').addEventListener('focus', () => { $('trknm').select(); fresh = true; }); $('trknm').addEventListener('click', () => { if (fresh) setTimeout(() => $('trknm').select()); fresh = false; });
    $('trknm').addEventListener('keydown', () => { fresh = false; });
    // after a delete or an import, the menu moves to a track (the new one; after a delete, the first in the game's list),
    // with no picker shown: the worker is told the name (its picker then answers with it, unseen) and More Tracks is
    // pressed (the game's own mouse, at the button); the game loads the track as if picked. The box stays up: the track
    // comes in beside it, and then under Export
    const fileOf = f => saved[f] || (window.stuntsBoot && stuntsBoot.files && stuntsBoot.files[f]) || null;
    let moving = 0; async function follow(name) { const n = ++moving; try { await go(name); } finally { if (n === moving) moving = 0; } }
    async function go(name) {
      if (!name) name = [...new Set([...(window.stockNames || []), ...Object.keys(saved)])].filter(n => /^[A-Z0-9_\-]{1,8}\.TRK$/.test(n)).sort()[0];   // (a longer name is the game's list's to show, not the pick's)
      if (!name) return; const there = async () => { for (let i = 0; i < 80 && !window.stuntsEditor; i++) { await sleep(50); const q = current(); if (q.name + '.TRK' === name && q.data) { await sleep(200); break; } } if (dlg.open) { refresh(); draw(); } };   // (the menu's 3D view is away for a moment meanwhile)
      // (its bytes are here: the menu is given them straight, as Random's Save does)
      const d = fileOf(name); if (d && d.length === TRK) { await told2(name.replace(/\.TRK$/, ''), { show: d }); return there(); }
      queue.push({ name: name.replace(/\.TRK$/, ''), data: 'pick' }); pump();
      while (queue.length || sending || Atomics.load(IB, 0) !== Atomics.load(IB, 1)) await sleep(20);
      await sleep(150);
      if (!(view && view.previewView) || window.stuntsPicker) return;   // (only while the track menu is up, and not its list)
      // (the pointer's own moves wait while this press is made: pointer.fake)
      pointer.fake = true;
      try {
        Atomics.store(mouseI, 1, Math.round(64 / 320 * 65535)); Atomics.store(mouseI, 2, Math.round(184 / 200 * 65535));
        await sleep(120); pointer.downInMenu = true; Atomics.store(mouseI, 3, 1);
        await sleep(150); Atomics.store(mouseI, 3, 0); pointer.downInMenu = false;
      } finally { pointer.fake = false; }
      await there();
    }
    // (for the Random track box, trkrnd.js: the map, the track on the menu, files in; show: a track on the menu that is no file yet. It adds: row, its button and this one; random, a track from its code)
    const told2 = async (name, data) => { queue.push({ name, data }); pump(); while (queue.length || sending || Atomics.load(IB, 0) !== Atomics.load(IB, 1)) await sleep(15); };
    window.StuntsTracks = { opener, bin, moving: () => !!moving || busy, chart, SIDE, piece, current, addFiles, exists, dpad, fileOf, validTrk, noScenery, show: (name, data) => told2(name, { show: data }), menu: () => told2('TRACKS', 'tracks') };
    // files dropped on the page (above): while the box or the track menu is up, taken in here, its question and answers with them
    window.trkDrop = list => {
      if (!dlg.open) { if (!(view && view.previewView) || window.stuntsPicker || document.querySelector('dialog[open]') || document.getElementById('setup')) return false; open(1); }
      else if (!page) turn(1); bring(list); return true;
    };
    dlg.addEventListener('dragover', e => { if (!ask.up && e.dataTransfer && [...e.dataTransfer.types].includes('Files') && !(told && told.drag)) { if (!page) turn(1); tell(null, 'Let go, and the file comes in.'); told.drag = true; } });
    dlg.addEventListener('dragleave', e => { if (told && told.drag && !dlg.contains(e.relatedTarget)) { told = null; draw(); } });

    // ---- the keys: I opens it; while it's up they are its own, and none reach the game (nor their releases). What a text
    // box needs is left to it
    const swallow = new Set();
    addEventListener('keyup', e => { if (swallow.delete(e.code)) { e.stopImmediatePropagation(); if (!/^(TEXTAREA|INPUT|BUTTON)$/.test(e.target.tagName)) e.preventDefault(); } }, true);
    addEventListener('keydown', e => {
      const k = e.code, ed = document.activeElement;
      if (!dlg.open) {
        if (k !== 'KeyI' || e.repeat || e.ctrlKey || e.altKey || e.metaKey || typing() || !(view && view.previewView) || window.stuntsPicker || document.getElementById('setup') || document.querySelector('dialog[open]')) return;
        swallow.add(k); e.stopImmediatePropagation(); e.preventDefault(); open(); return;
      }
      e.stopImmediatePropagation(); swallow.add(k); if (e.isComposing) return;
      const mark = /^(TEXTAREA|INPUT)$/.test(ed.tagName), many = ed.id === 'trkin', a = mark ? ed.selectionStart : 0, z = mark ? ed.selectionEnd : 0, mod = e.shiftKey || e.ctrlKey || e.metaKey || e.altKey;
      const no = () => e.preventDefault();
      if (k === 'Escape') { no(); if (!e.repeat) { if (ask.up) answered(false); else close(); } }
      else if (ask.up) { if (/^(Arrow|Tab)/.test(k)) { no(); $(ed.id === 'trkno' ? 'trkyes' : 'trkno').focus(); } else if (e.repeat) no(); }
      else if (k === 'Tab') { no(); step(e.shiftKey ? -1 : 1); }
      else if (k === 'PageUp' || k === 'PageDown') { no(); if (!e.repeat) turn(page ? 0 : 1); }
      else if (/^Arrow(Up|Down)$/.test(k) && !mod) { const d = k === 'ArrowDown' ? 1 : -1; if (many && ed.value && !(d < 0 ? a === 0 && z === 0 : a === ed.value.length)) return; no(); move(0, d); }
      else if (/^Arrow(Left|Right)$/.test(k) && !mod) { const d = k === 'ArrowRight' ? 1 : -1; if (mark && !ed.readOnly && ed.value && !(d < 0 ? a === 0 && z === 0 : a === ed.value.length)) return; no(); if (/^trktab/.test(ed.id)) turn(page ? 0 : 1); else move(d, 0); }
      else if (/Enter$/.test(k) && mark && !many) { no(); if (!e.repeat && !busy) act[ed.id === 'trknm' ? 'trkadd' : 'trkcopy'](); }
      else if (/^(Enter|NumpadEnter|Space)$/.test(k) && e.repeat && !mark) no();
    }, true);
    // ---- and a gamepad's (pollPad leaves the game its keys alone while it's up): d-pad or stick, A, B to close, the shoulder
    // buttons for the pages; Y opens it. (closed as the button is let go: held on, it was a key for the game)
    let was = {}, going = false;
    function padIn() {
      const gp = navigator.getGamepads ? [...navigator.getGamepads()].find(g => g && g.connected) : null; if (!gp) return;
      const dp = dpad(gp), b = i => !!(gp.buttons[i] && gp.buttons[i].pressed), x = gp.axes[0] || 0, y = gp.axes[1] || 0;
      const now = { u: dp.u || y < -0.6, d: dp.d || y > 0.6, l: dp.l || x < -0.6, r: dp.r || x > 0.6, a: b(0), x: b(1) || b(9), y: b(UI.dev.PAD.menu.KeyI), p: b(UI.dev.PAD.menu.PageUp) || b(UI.dev.PAD.menu.PageDown) }, hit = q => now[q] && was[q] === false;
      if (!dlg.open) { going = false; if (hit('y') && view && view.previewView && !window.stuntsPicker && !document.querySelector('dialog[open]')) open(); was = now; return; }
      const id = document.activeElement.id;
      if (ask.up) { if (hit('l') || hit('r') || hit('u') || hit('d')) $(id === 'trkno' ? 'trkyes' : 'trkno').focus(); if (hit('a')) answered(id === 'trkyes'); else if (hit('x')) answered(false); }
      else {
        if (hit('u')) move(0, -1); if (hit('d')) move(0, 1); for (const [q, d] of [['l', -1], ['r', 1]]) if (hit(q)) { if (/^trktab/.test(id)) turn(page ? 0 : 1); else move(d, 0); }
        if (hit('p')) turn(page ? 0 : 1);
        if (hit('a') && !busy) { if (id === 'trkx') going = true; else { const f = act[{ trkin: 'trkpaste', trknm: 'trkadd' }[id] || id]; if (f) f(); } } if (hit('x')) going = true;
        if (going && !now.a && !now.x) { going = false; close(); }
      }
      was = now;
    }
    let seenAt = -1e4, yours = false;   // (yours: the track on the menu is one of your own; looked up now and then)
    // shown on the track menu (its 3D overview up); looked at every frame, so it doesn't jump as the menu comes up
    const loop = () => { requestAnimationFrame(loop); const on = typeof view !== 'undefined' && !!view && !!view.previewView && !window.stuntsPicker && !window.stuntsBox && !window.stuntsEditor && !document.getElementById('setup') && !document.querySelector('dialog[open]'), row = window.StuntsTracks.row; if (on && performance.now() - seenAt > 400) { seenAt = performance.now(); const q = current(); yours = !!q.name && (load('stunts:' + q.name + '.TRK') != null || !!saved[q.name + '.TRK']); } bin.place(on && yours, row); opener.place(on, row); padIn(); }; requestAnimationFrame(loop);
  }
})();
