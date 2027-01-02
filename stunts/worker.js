// Runs the translated original game. It never returns to the event loop, so everything it shares
// with the page goes through SharedArrayBuffers: memory (VGA at A0000), the palette, and key events.
'use strict';
importScripts('cpu.js?v=__BUILD__', 'drv86.js?v=__BUILD__', 'dos.js?v=__BUILD__', 'hires-capture.js?v=__BUILD__');   // (the site's version in each address: see index.html)

// (a part that did not load: said, not a black page after the loading bar)
if (self.addEventListener) self.addEventListener('unhandledrejection', e => { if (typeof HostExit !== 'undefined' && e.reason instanceof HostExit) return; console.error(e.reason); postMessage({ type: 'error', message: 'A part of the game did not load. Load the page again.' }); });
onmessage = async e => {
  const { memory, palette, keys, saved, scene, bg, world, keepOriginal, audio, card, args, prefs, inbox, mouse, gate, gameFiles, code, og, holdCalc: HOLDCALC } = e.data;
  importScripts(code);   // the game's code, made by the page from your copy (boot.js)
  // your copy of the game (from the welcome screen), else the copy next to the page
  const files = gameFiles ? Object.assign({}, gameFiles) : {};
  // (which files: gen/files.json if there is one, else the server's directory listing of the Restunts copy, as tracks/ below)
  const list = gameFiles ? [] : await fetch('gen/files.json').then(r => r.ok ? r.json() : fetch('../vendor/restunts/stunts/')
    .then(r => r.text()).then(html => [...new Set([...html.matchAll(/href="([^"?/]+)"/g)].map(m => decodeURIComponent(m[1])))]));
  await Promise.all(list.map(async f => {
    const r = await fetch('../vendor/restunts/stunts/' + f);
    if (r.ok) files[f.toUpperCase()] = new Uint8Array(await r.arrayBuffer());
  }));
  // the developer copy's own tracks and replays: any file put in stunts/tracks/ (found through the server's directory
  // listing); with your own files (the zip), only the zip's tracks
  if (!gameFiles) try {
    const html = await (await fetch('tracks/')).text();
    const names = [...new Set([...html.matchAll(/href="([^"?/]+\.(?:trk|rpl))"/gi)].map(m => decodeURIComponent(m[1])))];
    await Promise.all(names.map(async n => { const r = await fetch('tracks/' + encodeURIComponent(n)); if (r.ok) files[n.toUpperCase()] = new Uint8Array(await r.arrayBuffer()); }));
  } catch (_) {}
  postMessage({ type: 'font', def: files['FONTDEF.FNT'], led: files['FONTLED.FNT'], slim: files['FONTN.FNT'], shapes: Object.fromEntries(['GAME1.P3S', 'GAME2.P3S', 'SDMAIN.PVS', 'GAME1.3SH', 'GAME2.3SH', 'SDMAIN.VSH'].filter(n => files[n]).map(n => [n, files[n]])) });   // (shapes: for the Random track box's pictures; the developer copy's files are known only here)
  postMessage({ type: 'files', names: Object.keys(files) });   // (the game's own files: the page's import/export knows which names are taken)   // (the page's race display draws with the game's fonts)
  if (gate) Atomics.wait(new Int32Array(gate), 0, 0, 60000);   // (all read in; the page is still making its shaders, behind its loading screen: main.js)
  const k = new Int32Array(keys);
  const pc = new StuntsPC(StuntsCode, {
    files, saved, memory, palette, mouse, joy: new Int32Array(keys, 4 * 1032, 4),   // (the page's gamepad as the game's joystick: k[1032..1035])
    log: s => { if (/unhandled/.test(s) || /not found/.test(s) && /^(localhost|127\.)/.test(location.hostname)) console.log('[dos]', s); },   // (the files the game looks for and goes on without: only while developing)
    onExit: code => { postMessage({ type: 'exit', code }); throw new HostExit(code); },
    onSave: (name, data) => postMessage({ type: 'save', name, data: data.slice() }),
    onDelete: name => postMessage({ type: 'delete', name }),
  });
  // the game stopping itself (its fatal_error: out of memory, a file it can't do without): the page is told why
  // before the game exits, so the welcome page can say so (an add-on car too big for the game's memory did this)
  { const f = StuntsCode.P.fatal_error;
    if (f) StuntsCode.P.fatal_error = function (r, m, P, e) {
      try {
        const fmt = m.cstr(r.ds, m.rw(r.ss, r.sp + 4)); let n = 0;
        const text = fmt.replace(/%[sxd]/g, c => { const w = m.rw(r.ss, r.sp + 6 + 2 * n++); return c === '%s' ? m.cstr(r.ds, w) : c === '%x' ? w.toString(16) : String(w); }).replace(/\s+/g, ' ').trim();
        postMessage({ type: 'fatal', text });
      } catch (_) {}
      return f(r, m, P, e);
    }; }
  // key events from the page: ring of (scancode | down << 16 | ascii << 17)
  let lastDown = 0;
  pc.hook = () => {
    let rd = Atomics.load(k, 1);
    const wr = Atomics.load(k, 0);
    while (rd !== wr) {
      const v = k[2 + rd];
      if ((v >> 16) & 1) lastDown = v & 0xFFFF;
      pc.keyEvent(v & 0xFFFF, (v >> 16) & 1, (v >>> 17) & 0xFF);
      rd = (rd + 1) & 1023;
    }
    Atomics.store(k, 1, rd);
  };
  // AdLib: the OPL register writes go to the page's synthesiser (opl-worklet.js) through a shared ring
  if (audio) {
    const RING = 8192, I = new Int32Array(audio, 0, 2), R = new Uint8Array(audio, 8, 256), F = new Float64Array(audio, 512, RING * 2), T0 = performance.timeOrigin;
    pc.onOpl = (a, v, t) => { R[a] = v; const w = I[0], j = (w % RING) * 2; F[j] = T0 + t; F[j + 1] = (a << 8) | v; Atomics.store(I, 0, w + 1); };
    // (the MT-32 driver's MIDI bytes, with /smt: the same ring, told apart by 10000h; mt32-worklet.js, issue 13)
    pc.onDriverFail = error => postMessage({ type: 'mt32', error });
    pc.onMidi = (b, t) => { const w = I[0], j = (w % RING) * 2; F[j] = T0 + t; F[j + 1] = 0x10000 | b; Atomics.store(I, 0, w + 1); };
  }
  // our own card: the game's score, note by note, into a ring of its own beside the AdLib's, which goes on untouched
  // (scorefeed.js; card-worklet.js plays it). Whatever is wrong with it, the page is told and the AdLib plays
  if (card) {
    const bad = why => { Atomics.store(new Int32Array(card), 1, 1); postMessage({ type: 'card', error: String(why) }); };
    try {
      importScripts('scorefeed.js?v=__BUILD__');
      const put = CardRing(card, performance.timeOrigin), err = ScoreFeed(pc, StuntsCode, (t, kind, a, b, c, d, e) => kind === 'bad' ? bad(a) : put(t, kind, a, b, c, d, e));
      if (err) bad(err);
    } catch (e) { bad(e && e.message || e); }
  }
  // the chase camera (C) starts straight behind the car, a little lower than the original's default
  pc.ww(StuntsCode.DSEG, StuntsCode.SYM.custom_camera_azimuth_angle, 512);
  pc.ww(StuntsCode.DSEG, StuntsCode.SYM.custom_camera_elevation_angle, 56);
  if (scene) StuntsHires.install(pc, StuntsCode, scene, bg, { keepOriginal, og, world, hud: h => postMessage(Object.assign({ type: 'hud' }, h)) });   // (the clock's LED font has digits only)
  // the pause (P): any key resumes; Esc resumes and opens the race menu at once (else it takes a second Esc)
  let pausedScr = null; const pau = StuntsCode.P.do_pau_restext;
  StuntsCode.P.do_pau_restext = function (r, m, P, e) {
    lastDown = 0;
    // (the page has the screen as it was without the PAUSE box, for as long as that stands: the Effects menu shows it, fx.js)
    const arrowOff = () => { if (pc.rb(StuntsCode.DSEG, StuntsCode.SYM.mouse_isdirty)) { pc.call(r, P, 'mouse_draw_opaque_check', 4); return true; } return false; }, M8 = new Uint8Array(memory);
    arrowOff();   // (the box puts it on again itself)
    const first = pausedScr = M8.slice(0xA0000, 0xA0000 + 64000); postMessage({ type: 'pause', screen: pausedScr });
    const ret = pau(r, m, P, e);
    // (drawn again meanwhile, in the other look (H): the game has put back, where its box was, what it kept from before: the new picture there too)
    if (pausedScr !== first) {
      const arrow = arrowOff(); M8.set(pausedScr, 0xA0000);
      if (bg) { const B8 = new Uint8Array(bg); for (let i = 0; i < 64000; i++) if (pausedScr[i] === 233) B8[128000 + i] = 1; }
      if (arrow) pc.call(r, P, 'mouse_draw_transparent_check', 4);
    }
    pausedScr = null;
    postMessage({ type: 'pause', screen: null });
    if (lastDown === 1) { pc.keyEvent(1, 1, 27); pc.keyEvent(1, 0, 0); }
    return ret;
  };
  // Your last car, paint, gearbox, opponent and track (gameconfig's first 22 bytes, kept by the page): put
  // back over the game's defaults at start-up (the track named there is the one it loads next), if their
  // files are there. The page is told whenever they may have changed (after the car, opponent and track
  // menus, and as a race starts).
  const CFG = SY_ => SY_.gameconfig, GC = 22;
  const sdc = StuntsCode.P.set_default_car;
  StuntsCode.P.set_default_car = function (r, m, P, e) {
    const ret = sdc(r, m, P, e);
    if (prefs && prefs.length === GC) {
      const str = (o, n) => { let t = ''; for (let i = 0; i < n && prefs[o + i]; i++) t += String.fromCharCode(prefs[o + i]); return t; };
      const has = n => !!(files[n] || pc.saved[n]);
      const car = str(0, 4), opp = prefs[6] ? str(7, 4) : null, trk = str(13, 8);
      // (the track gone since: the car and the opponent are kept all the same)
      const there = /^[A-Z0-9_~\-]+$/i.test(trk) && has(trk.toUpperCase() + '.TRK');
      if (has('CAR' + car + '.RES') && (!opp || has('CAR' + opp + '.RES')))
        for (let i = 0; i < (there ? GC : 13); i++) pc.wb(StuntsCode.DSEG, CFG(StuntsCode.SYM) + i, prefs[i]);
    }
    return ret;
  };
  // (Save: the name goes straight into the race's set-up, and Esc left it there half typed, or, after the question whether to write over
  // another track, that one's. Kept from the first time the box opens in the editor till a track is written, and put back when none was; a replay's
  // Save uses the same box, and its name put back here gave the next track the last one's)
  let nameWas = null, inEd = false, edBp = 0, goes = false, why = false; const nameAt = () => (StuntsCode.DSEG << 4) + StuntsCode.SYM.gameconfig + 13, nameBack = () => { if (nameWas) pc.mem.set(nameWas, nameAt()); nameWas = null; };
  { const kept = pc.onSave; pc.onSave = (n, d) => { if (/\.TRK$/i.test(n)) nameWas = null; return kept.call(pc, n, d); }; }
  // the track editor (load_tracks_menu_shapes is, in fact, the whole editor): the page shows its terrain button
  { const ed = StuntsCode.P.load_tracks_menu_shapes;
    // (at: its stack frame, where it keeps whether the keys are on the map or beside it, and on which line there: qol.js, reach)
    // (jump: in Stunts 1.0 the editor and another routine jump into each other at every key, and as calls that never return they ran out of room after some
    // hundreds of keys, and the track was gone: such a jump back only says where to, and goes on from here)
    let jump = 0;
    // (why: Let's Drive on a track that can't be raced went straight to the editor without a word, and what is wrong was told only by its C key, which
    // nothing speaks of: pressed for you, once, as soon as the editor runs, see input_checking below)
    { const tm = StuntsCode.P.run_tracks_menu; StuntsCode.P.run_tracks_menu = function (r, m, P, e) { why = !!m.rw(r.ss, (r.sp + 4) & 0xFFFF); return tm(r, m, P, e); }; }
    StuntsCode.P.load_tracks_menu_shapes = function (r, m, P, e) { if (inEd && e) { jump = e; return; } nameWas = null; inEd = true; show = null; postMessage({ type: 'editor', on: true, at: (r.ss << 4) + ((r.sp - 2) & 0xFFFF) }); edBp = (r.sp - 2) & 0xFFFF; goes = false; try { do { jump = 0; ed(r, m, P, e); e = jump; } while (jump); } finally { if (pc.mem[nameAt()]) nameBack(); nameWas = null; inEd = why = false; postMessage({ type: 'editor', on: false }); } }; }
  // (and leaving it with a track that can't be raced asks first: nobody thinks it done till Let's Drive. The game's own check and its own words, as its C key has
  // them (seg009, loc_2B3EA), in its own box, with two buttons more. Asked where the editor has just made up its mind to end (its variable at [bp-188h] 0) and
  // takes what keys are left over: put back to 1 there it goes on, with all as it was, and by that C key's own way, its box left out, to the place of the fault)
  { const S = StuntsCode.SYM, D = StuntsCode.DSEG, ci = StuntsCode.P.check_input, sd = StuntsCode.P.show_dialog, WORDS = S.aEokenseieemseedewwefuenpestej, GOES = StuntsOff(StuntsCode).bp('load_tracks_menu_shapes', -392);
    if (ci && sd && WORDS != null && S.performGraphColor != null) {
      let quiet = 0, asking = false; const ic = StuntsCode.P.input_checking, on = r => pc.mem[(r.ss << 4) + ((r.bp + GOES) & 0xFFFF)];
      StuntsCode.P.input_checking = function (r, m, P, e) { if (inEd && !goes && r.bp === edBp && on(r) === 1) { goes = true; if (why) { why = false; pc.keyEvent(46, true, 99); pc.keyEvent(46, false); } } return ic(r, m, P, e); };   // (goes: the editor is up and running, its variable set)
      StuntsCode.P.show_dialog = function (r, m, P, e) { if (quiet && inEd && Date.now() - quiet < 1500) { quiet = 0; m.ret(r, 4, 0); r.ax = 0; return; } quiet = 0; return sd(r, m, P, e); };
      StuntsCode.P.check_input = function (r, m, P, e) {
        const ret = ci(r, m, P, e);
        if (inEd && goes && !asking && r.bp === edBp && on(r) === 0) {
          const was = Object.assign({}, r); asking = true;
          try {
            m.call(r, P, 'track_setup', 4); const bad = r.ax & 0xFF; if (!bad) return ret;
            m.push(r, (WORDS + bad * 3) & 0xFFFF); m.push(r, m.rw(r.ss, (r.bp - 32) & 0xFFFF)); m.push(r, m.rw(r.ss, (r.bp - 34) & 0xFFFF)); m.call(r, P, 'locate_text_res', 4); r.sp = (r.sp + 6) & 0xFFFF;
            const told = m.cstr(r.dx, r.ax), chx = S.aChx; let gap = '}';   // (between words and buttons: in the two versions of 1990 their own boxes have a ']' there, and a '}' is drawn, as nothing)
            if (chx != null) { m.push(r, chx); m.push(r, m.rw(r.ss, (r.bp - 32) & 0xFFFF)); m.push(r, m.rw(r.ss, (r.bp - 34) & 0xFFFF)); m.call(r, P, 'locate_text_res', 4); r.sp = (r.sp + 6) & 0xFFFF; if (!m.cstr(r.dx, r.ax).includes('}')) gap = ']'; }
            const text = told + gap + '[Keep Editing[Exit Editor]'; r.sp = (r.sp - ((text.length + 2) & ~1)) & 0xFFFF; const a = r.sp; for (let i = 0; i <= text.length; i++) m.wb(r.ss, (a + i) & 0xFFFF, text.charCodeAt(i) || 0);
            for (const v of [0, 0, m.rw(D, S.performGraphColor), 0xFFFF, 0xFFFF, r.ss, a, 1, 2]) m.push(r, v);
            m.call(r, P, 'show_dialog', 4); const out = r.ax === 1; Object.assign(r, was); m.call(r, P, 'check_input', 4);
            if (!out) { pc.mem[(r.ss << 4) + ((r.bp + GOES) & 0xFFFF)] = 1; quiet = Date.now(); pc.keyEvent(46, true, 99); pc.keyEvent(46, false); }
          } finally { asking = false; Object.assign(r, was); }
        }
        return ret;
      };
    } }
  // the Options screen (run_option_menu, as long as it is up): the page shows its Wheel button there (lgffb.js)
  // (up: the same in the shared header (hires-capture.js), there as soon as the screen is: the message came a picture late, and the screen in 4:3)
  { const om = StuntsCode.P.run_option_menu, up = v => { if (scene) Atomics.store(new Int32Array(scene), 5, v); };
    if (om) StuntsCode.P.run_option_menu = function (r, m, P, e) { up(1); postMessage({ type: 'options', on: true }); try { return om(r, m, P, e); } finally { up(0); postMessage({ type: 'options', on: false }); } }; }
  const tellPrefs = () => { const a = new Uint8Array(GC); for (let i = 0; i < GC; i++) a[i] = pc.rb(StuntsCode.DSEG, CFG(StuntsCode.SYM) + i);
    // (a random track only looked at, no file of that name: the one before it is what the next visit begins with, not a name it can't find)
    { let n = ''; for (let i = 13; i < 21 && a[i]; i++) n += String.fromCharCode(a[i]); const f = n.toUpperCase() + '.TRK'; if (fed && fed.name === n.toUpperCase() && !pc.saved[f] && !pc.files[f]) a.set(fed.before, 13); }
    postMessage({ type: 'prefs', data: a }); };
  for (const name of ['run_car_menu', 'run_opponent_menu', 'run_tracks_menu', 'draw_track_preview']) {   // (the preview: a track was chosen)
    const f = StuntsCode.P[name];
    StuntsCode.P[name] = function (r, m, P, e) { const ret = f(r, m, P, e); tellPrefs(); return ret; };
  }
  // back with a gamepad (k[1038]: its B is what pressed Esc, qol.js): the car's and the opponent's screens of 1990 take Esc for Enter, the button
  // that is lit, Next too; the track editor and the results take it for nothing. A pad's goes to Done, and on the results to Main Menu: each of
  // them asks for a key and, over and over, which of its buttons the mouse is on, and is told that one there (the editor, by the place too. The
  // last two only light it: a second press leaves). last: the same screen as asked before the key, not one that came up with it
  { const P0 = StuntsCode.P, D = StuntsCode.DSEG, S = StuntsCode.SYM, ic = P0.input_checking, mh = P0.mouse_multi_hittest; let out = false, last = '';
    const HOME = { [S.carmenu_buttons_y1]: 0, [S.opponentmenu_buttons_x1]: 4, [S.trackmenu2_buttons_x1]: 4 }, ENDS = { [S.hiscore_buttons_y1]: 3, [S.hiscore_buttons_y1 + 2]: 2 };   // (by where its buttons' places lie: the results have them two ways, without the first button too)
    P0.input_checking = function (r, m, P, e) { const ret = ic(r, m, P, e); out = r.ax === 0x1B && !!Atomics.load(k, 1038); return ret; };
    P0.mouse_multi_hittest = function (r, m, P, e) {
      const arg = i => pc.rw(r.ss, (r.sp + i) & 0xFFFF), x = arg(6), y = arg(10), ret = mh(r, m, P, e), same = last === x + ',' + y, go = out && same; last = x + ',' + y; out = false; if (!go) return ret;
      const n = x in HOME ? HOME[x] : ENDS[y]; if (n == null) return ret;
      r.ax = r.ax & 0xFF00 | n; if (x === S.trackmenu2_buttons_x1) { pc.ww(D, S.mouse_xpos, 292); pc.ww(D, S.mouse_ypos, 180); } return ret;
    }; }
  // files dropped on the page arrive through a shared inbox (the worker never returns to its event loop):
  // Int32 [0] the page's count, [1] the worker's, [2] the data's length (-1: delete the file; -2: the track the track menu
  // takes next, see below; -3: restart, -4: rewind; -5: the track menu shows this track, its bytes in the data, no file; -7: from the main menu to the track menu; -8: the Replay Menu answers Continue Driving); the name (16 bytes) at 16, data at 32
  let pick = null, restartAt = 0, driveAt = 0, rewindAsk = 0, show = null, feed = null, trackMenu = false, fed = null, mainBp = -1, toTracks = false;   // (trackMenu: its own loop is up, not the editor or the list of files it opens: only there is -5 taken, or it came into force later, over an edited track; fed: the track shown without a file, and the name that was there before)
  if (inbox) {
    const IB = new Int32Array(inbox, 0, 4), IU = new Uint8Array(inbox), hook0 = pc.hook;
    pc.hook = now => {
      hook0(now);
      const want = Atomics.load(IB, 0);
      if (want !== Atomics.load(IB, 1)) {
        let name = ''; for (let i = 16; i < 32 && IU[i]; i++) name += String.fromCharCode(IU[i]);
        if (IB[2] === -3) {
          restartAt = Date.now();
          // (in a crash, or in the water, the original leaves for its results by itself and the Replay Menu, which answers, never comes: told
          // here to end the race as Esc does. Not a finished one, 3: its time is kept)
          const Dr = StuntsCode.DSEG, St = StuntsCode.SYM.state, GS = StuntsCode.STRUCTS.GAMESTATE.fields, c = pc.rb(Dr, St + GS.playerstate + StuntsCode.STRUCTS.CARSTATE.fields.car_crashBmpFlag);
          if (inRun && (c === 1 || c === 2)) pc.wb(Dr, St + GS.game_3F6autoLoadEvalFlag, 4);
        }
        else if (IB[2] === -4) rewindAsk++;   // (Q: a second back, see below)
        else if (IB[2] === -8) driveAt = Date.now();   // (from the replay's panel back to driving, see show_dialog)
        else if (IB[2] === -2) pick = { name: name.toUpperCase(), t: Date.now() };
        else if (IB[2] === -7) toTracks = mainBp >= 0;
        else if (IB[2] === -5) { if (trackMenu && !inEd) show = { name: name.toUpperCase(), data: IU.slice(32, 32 + 1802) }; }
        else if (IB[2] < 0) delete pc.saved[name.toUpperCase()]; else pc.saved[name.toUpperCase()] = IU.slice(32, 32 + IB[2]);
        Atomics.store(IB, 1, want); Atomics.notify(IB, 1);
      }
    };
  }
  // A paused race (Esc) draws no more 3D frames, so switching HD and OG there would show nothing new: the
  // picture is drawn once more, in the new look, from the game's state. Asked here, not by the page, which guessed by how old its last picture was:
  // only while the picture stands (paused, or a stopped replay, is_in_replay) and has for a tenth of a second, and is of the other look than the one
  // chosen, or the page has asked for it anew since (og[2] counts: HD explosions on or off after a crash, fx.js). Driving, or a replay playing, the next one comes in the new look by itself; drawn here, in the middle of the dashboard's, it left coloured
  // noise all over that, ended the race, or hung the replay
  if (og) {
    const oI = new Int32Array(og), hook1 = pc.hook || (() => {});
    const mem8 = new Uint8Array(memory), bg8 = bg ? new Uint8Array(bg) : null;
    pc.hook = (now, r) => {
      hook1(now, r);
      if (!r || inUF || !inRun || !lastUF || lastUF[2] === Atomics.load(oI, 0) && lastUF[3] === Atomics.load(oI, 2)) return;   // (only inside the race routine, never inside a frame being drawn: between them, the game waiting)
      if (!pausedScr && (pc.rb(StuntsCode.DSEG, StuntsCode.SYM.game_replay_mode) !== 2 || !pc.rb(StuntsCode.DSEG, StuntsCode.SYM.is_in_replay)) || performance.now() - ufAt < 100) return;
      const half = v => { if (scene) Atomics.store(new Int32Array(scene), 4, v); }; half(1);   // (until all of it is there the page shows the one before)
      const save = { ax: r.ax, bx: r.bx, cx: r.cx, dx: r.dx, si: r.si, di: r.di, bp: r.bp, sp: r.sp, ds: r.ds, es: r.es, f: pc.flagsWord(r) };
      pc.inIrq = true;
      // (the mouse arrow taken off first and put on again after, as the game does round its own drawing: what it keeps of the screen under it was of the other look)
      const arrow = pc.rb(StuntsCode.DSEG, StuntsCode.SYM.mouse_isdirty) !== 0, hand = n => { r.ds = StuntsCode.DSEG; pc.call(r, StuntsCode.P, n, 4); };
      if (arrow) hand('mouse_draw_opaque_check');
      // (the picture is drawn over the whole screen: the replay panel at the bottom, black at its edges, is put back)
      const S0 = mem8.slice(0xA0000, 0xA0000 + 64000), M0 = bg8 ? bg8.slice(128000, 192000) : null;
      // (its top, as the game has it: the dashboard's, or the replay panel's 151 while that is up; 200, none of either)
      const Dp = StuntsCode.DSEG, Sp = StuntsCode.SYM, top = Math.min(pc.rw(Dp, Sp.dashbmp_y_copy), pc.rb(Dp, Sp.game_replay_mode) === 2 && (pc.rb(Dp, Sp.replaybar_toggle) || pc.rb(Dp, Sp.is_in_replay)) ? 151 : 200);
      const far = (nm, hi, lo) => { r.ds = Dp; pc.push(r, hi); pc.push(r, lo); pc.call(r, StuntsCode.P, nm, 4, 0); };
      try {
        far('update_frame', lastUF[1], lastUF[0]);
        // (and what of the dashboard stands up into the view, the curved top of some, as the game puts it over each picture: its shape cut out, then drawn in. Asked for as the game does, not by its byte_449E2: the map of December 1990's version has that in the wrong place)
        if (Sp.dastbmp_y != null && pc.rw(Dp, Sp.dastbmp_y) && pc.rb(Dp, Sp.dashb_toggle) && !pc.rb(Dp, Sp.followOpponentFlag)) { far('shape2d_render_bmp_as_mask', pc.rw(Dp, Sp.dasmshapeptr + 2), pc.rw(Dp, Sp.dasmshapeptr)); far('shape2d_op_unk4', pc.rw(Dp, Sp.dastseg), pc.rw(Dp, Sp.dastbmp_y2)); }
      } finally { pc.inIrq = false; }
      if (top < 200) { mem8.set(S0.subarray(top * 320), 0xA0000 + top * 320); if (bg8) bg8.set(M0.subarray(top * 320), 128000 + top * 320); }
      // (the PAUSE box, the smallest rectangle round where the screen differed from what it was before the box came up: over the new picture again.
      // Not dot by dot: a car's black windows under the black box were no different, and showed through it)
      if (pausedScr) {
        const was = pausedScr; pausedScr = mem8.slice(0xA0000, 0xA0000 + 64000); postMessage({ type: 'pause', screen: pausedScr });
        let x0 = 320, x1 = 0, y0 = 200, y1 = 0; for (let i = 0; i < 64000; i++) if (S0[i] !== was[i]) { const x = i % 320, y = (i / 320) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = y + 1; }
        for (let y = y0; y < y1; y++) { const a = y * 320 + x0, b = y * 320 + x1; mem8.set(S0.subarray(a, b), 0xA0000 + a); if (bg8) bg8.fill(0, 128000 + a, 128000 + b); }
      }
      if (arrow) { pc.inIrq = true; try { hand('mouse_draw_transparent_check'); } finally { pc.inIrq = false; } }
      half(0);
      Object.assign(r, save); pc.setFlags(r, save.f);
    };
  }
  // Re-Start Driving in the Replay Menu sits next to Continue Driving, and picked by mistake it throws the race away: the
  // page asks first (og[5] asked, og[6] answered, og[7] the answer) and the game waits; not wanted, the game's own menu
  // shows again
  if (og && StuntsCode.P.show_dialog) {
    const oI = new Int32Array(og), sd = StuntsCode.P.show_dialog;
    const isReplayMenu = (r, sp) => {   // (the "men" text: its third and fourth arguments, the text's far address)
      const off = pc.rw(r.ss, (sp + 8) & 0xFFFF), seg = pc.rw(r.ss, (sp + 10) & 0xFFFF);
      let t = ''; for (let i = 0; i < 160; i++) t += String.fromCharCode(pc.rb(seg, (off + i) & 0xFFFF));
      return t.includes('Re-Start Driving');
    };
    StuntsCode.P.show_dialog = function (r, m, P, e) {
      const sp = r.sp, menu = isReplayMenu(r, sp);
      // (og[4]: the dashboard as this menu is shown, plus 1: after Continue Driving, which turns it on as the original's
      // does, the page puts back what the menu's Display Options left, main.js)
      if (menu) Atomics.store(oI, 4, pc.rb(StuntsCode.DSEG, StuntsCode.SYM.dashb_toggle) + 1);
      // (Backspace on the page, or B on a pad: "Continue Driving" (3) at once, unseen. The game's own rules stand: wound back, it asks itself before
      // the rest is dropped; where the menu has that line greyed (after a crash), or the race is over and has its evaluation, the menu comes up as ever.
      // Its seventh argument: which lines are greyed, a word each)
      const quick = driveAt && Date.now() - driveAt < 4000; if (menu) driveAt = 0;
      if (menu && quick) { const g = pc.rw(r.ss, (sp + 18) & 0xFFFF), grey = i => pc.rw(r.ss, (g + 2 * i) & 0xFFFF) !== 0; if (!grey(3) && grey(1)) { m.ret(r, 4, 0); r.ax = 3; return; } }
      // (its eight arguments as given: it writes the menu's centred place over the two that ask for it, -1, and shown
      // again from those it came out shifted)
      const args = []; for (let i = 0; i < 8; i++) args.push(pc.rw(r.ss, (sp + 4 + i * 2) & 0xFFFF));
      for (;;) {
        const ret = sd(r, m, P, e);
        if (!menu || (r.ax & 0xFFFF) !== 2) return ret;   // (2: Re-Start Driving; its caller counts from 1)
        const ask = Atomics.add(oI, 5, 1) + 1;
        while (Atomics.load(oI, 6) !== ask) Atomics.wait(oI, 6, Atomics.load(oI, 6), 250);
        if (Atomics.load(oI, 7)) return ret;
        r.sp = sp;   // (shown again, from the same call: its arguments and return address are still on the stack)
        for (let i = 0; i < 8; i++) pc.ww(r.ss, (sp + 4 + i * 2) & 0xFFFF, args[i]);
      }
    };
  }
  // Music after a race: the title song's header names its instruments (4 letters each), and setting it up
  // writes over each name a pointer into the voice file. When the song is still in the game's file cache
  // (enough memory: it was not evicted during the race) but the voice file was loaded again elsewhere, the
  // second setup finds no names, only pointers into freed memory: no drums. The names are put back first.
  // Music after a race: setting up a song points the drums (BASD, SNAR, TOMM, RIDE, CRSH, CHHT, OHHT) into its
  // voice file. Back at the menu the title song comes from the game's file cache, already set up, so the game
  // skips that step and the drums still point into the race's voice file, since freed: no drums. The drums
  // the title's own voice file gave them are put back.
  { const P = StuntsCode.P, init = P.init_audio_resources, amsi = P.audio_map_song_instruments, D = StuntsCode.DSEG, S = StuntsCode.SYM;
    const DR = ['basdres', 'snarres', 'tommres', 'rideres', 'crshres', 'chhtres', 'ohhtres'];
    if (init && amsi && DR.every(n => S[n] != null)) {
      const kept = new Map(); let mapped = false;
      const vceKey = r => { const a = ((pc.rw(r.ss, (r.sp + 10) & 0xFFFF) << 4) + pc.rw(r.ss, (r.sp + 8) & 0xFFFF)) & 0xFFFFF; return a + ':' + Array.from(pc.mem.slice(a, a + 16)).join(','); };
      P.audio_map_song_instruments = function (r, m, PP, e) { const ret = amsi(r, m, PP, e); mapped = true; return ret; };
      P.init_audio_resources = function (r, m, PP, e) {
        const key = vceKey(r); mapped = false;
        const ret = init(r, m, PP, e);
        if (mapped) kept.set(key, DR.map(n => [pc.rw(D, S[n]), pc.rw(D, S[n] + 2)]));
        else { const k = kept.get(key); if (k) DR.forEach((n, i) => { pc.ww(D, S[n], k[i][0]); pc.ww(D, S[n] + 2, k[i][1]); }); }
        return ret;
      };
    }
  }
  // No attract mode: the game starts its demo ("Professional Driver") after a few minutes without input, which
  // cut into whatever was going on (a track being built, the page's own boxes open). Its idle count is held at 0.
  { const hook2 = pc.hook || (() => {}), D2 = StuntsCode.DSEG, IC = StuntsCode.SYM.idle_counter;
    if (IC != null) pc.hook = (now, r) => { hook2(now, r); pc.ww(D2, IC, 0); }; }
  // count rendered 3D frames for the page (k[1030])
  const uf = StuntsCode.P.update_frame;
  // A race starts with the game driving the car out of the start truck (game_replay_mode 1, byte_4393C
  // non-zero), which any key but the race shortcuts skips: Space is pressed for the player as soon as the intro is running (its game
  // frames advancing: keys pressed while the race loads are dropped), so the car is on the line at once.
  const D = StuntsCode.DSEG, SY = StuntsCode.SYM;
  let rewinding = false;
  function rewind(r, m, P, seconds) {
    const GS = StuntsCode.STRUCTS.GAMESTATE.fields, GI = StuntsCode.STRUCTS.GAMEINFO.fields, fr = SY.state + GS.game_frame;
    const now = pc.rw(D, fr), fps = (SY.framespersec != null && pc.rw(D, SY.framespersec)) || 20, to = Math.max(0, now - seconds * fps);
    rewinding = true; const irq = pc.inIrq; pc.inIrq = true;   // (the timer held off while it winds back: in the replay its tick would end the race)
    try {
      pc.wb(D, SY.game_replay_mode, 2);   // (the recorded keys, as a replay plays)
      pc.wb(D, SY.is_in_replay, 1);   // (and as a replay for the sound: driven again, each frame told the sound driver the car's state, and the engine was left silent; issue 36)
      pc.push(r, to); pc.call(r, P, 'restore_gamestate', 4); r.sp = (r.sp + 2) & 0xFFFF;
      while (pc.rw(D, fr) < to) pc.call(r, P, 'update_gamestate', 4);
    } finally { rewinding = false; pc.inIrq = irq; }
    // "Continue Driving" (loc_244A7, less what is the menu's own: the camera and the dashboard stay as they were)
    pc.ww(D, SY.elapsed_time2, to); pc.ww(D, SY.gameconfig + GI.game_recordedframes, to);
    pc.wb(D, SY.game_replay_mode, 0); pc.wb(D, SY.state + GS.game_3F6autoLoadEvalFlag, 0); pc.ww(D, SY.state + GS.game_frame_in_sec, 0); pc.wb(D, SY.byte_449E6, 0);
    pc.wb(D, SY.byte_449DA, 0); pc.wb(D, SY.is_in_replay, 0);   // (the race no longer over, nor a replay: as the menu leaves them)
    if (SY.byte_42D26 != null) pc.wb(D, SY.byte_42D26, 0);   // (the car's sounds as none playing: the next frame starts the engine and any skid again, as the car is)
    pc.wb(D, SY.byte_43966, to ? 3 : 1);   // (back on the line: a race like any other, as after a restart. Else marked continued, as that menu marks a race taken up again from a rewound replay
    // (loc_24453): the results say so, and its time goes in no high score table (byte_43966 & 6))
    return to;
  }
  let intro = null;
  let lastUF = null, ufAt = 0, inUF = 0, inRun = 0, lastGF = -1, runBp = -1;
  // The original's bump bug: after touching the other car, a car's extra wheel angle (car_36MwhlAngle) dies away by
  // 15/16 a frame, rounded down: from a positive value it reaches 0, from -15 it stays (-225 >> 4 = -15), and the car
  // pulls left for good. Here, after the original's own update, a value stuck in -15..-1 shrinks as a positive one does.
  // Not in a replay: a replay is the race driven again from its keys, and one recorded in DOS hit the bug there
  // (mr-finster/stunts-hd#1: 0051 left the road and drowned)
  // Off for now (2026-10-15): it changed the physics replays recorded in DOS were made with; kept to turn back on
  const BUMPFIX = false;
  { const ug = StuntsCode.P.update_grip; if (BUMPFIX && ug) StuntsCode.P.update_grip = function (r, m, P, e) {
    // (issue 10: the two fields by their names in the car's state, not by number; Feb 1991's update_grip is the same
    // routine compiled tighter, its first argument and these fields where 1.1 has them)
    const CSF = StuntsCode.STRUCTS.CARSTATE.fields, WA = CSF.car_36MwhlAngle, AZ = CSF.car_angle_z;
    const cs = pc.rw(r.ss, (r.sp + 4) & 0xFFFF), ret = ug(r, m, P, e), Dg = StuntsCode.DSEG;
    let w = pc.rw(Dg, cs + WA); if (w > 32767) w -= 65536;
    if (w < 0 && w > -16 && pc.rw(Dg, cs + AZ) === 0 && !pc.rb(Dg, StuntsCode.SYM.is_in_replay)) pc.ww(Dg, cs + WA, (-((-w * 15) >> 4)) & 0xFFFF);
    return ret;
  }; }
  // a track the page has just added (or the one to show after a delete): the track menu's More Tracks is pressed for it
  // (qol.js) and the picker answers at once with its name, unseen, as if chosen there; the game then loads it as ever.
  // Only a track's picker, and only for a few seconds after the page asked
  // R on the page: Esc pauses the race into its replay, Esc again asks for the Replay Menu, and the menu answers
  // "Re-Start Driving" (2) at once, unseen: the game starts the race again as from the menu
  { const sd = StuntsCode.P.show_dialog; if (sd) StuntsCode.P.show_dialog = function (r, m, P, e) {
    if (restartAt && Date.now() - restartAt < 12000 && pc.mem[(StuntsCode.DSEG << 4) + StuntsCode.SYM.game_replay_mode] !== 0) { restartAt = 0; postMessage({ type: 'restarted' }); m.ret(r, 4, 0); r.ax = 2; return; }
    // (?holdcalc=ms, to look at it: the Calculating Opponent Time box kept up that long; a fast machine has the time worked
    // out before the box is seen, issue 37)
    if (HOLDCALC) { const sp = r.sp, off = pc.rw(r.ss, (sp + 8) & 0xFFFF), seg = pc.rw(r.ss, (sp + 10) & 0xFFFF);
      let t = ''; for (let i = 0; i < 60; i++) t += String.fromCharCode(pc.rb(seg, (off + i) & 0xFFFF));
      if (/alculating/.test(t)) { const ret = sd(r, m, P, e); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, HOLDCALC); return ret; } }
    return sd(r, m, P, e);
  }; }
  { const fsd = StuntsCode.P.do_fileselect_dialog; if (fsd) StuntsCode.P.do_fileselect_dialog = function (r, m, P, e) {
    const buf = pc.rw(r.ss, (r.sp + 6) & 0xFFFF), ext = pc.rw(r.ss, (r.sp + 8) & 0xFFFF), D = StuntsCode.DSEG;
    let x = ''; for (let i = 0; i < 4; i++) x += String.fromCharCode(pc.mem[(D << 4) + ext + i] | 0x20);
    if (feed && x === '.trk') { let n = ''; for (let i = 0; i < 9; i++) n += String.fromCharCode(pc.rb(D, buf + i)); if (!fed || fed.name !== n.replace(/\0.*/s, '')) fed = { before: pc.mem.slice((D << 4) + buf, (D << 4) + buf + 9) }; fed.name = feed.name; for (let i = 0; i < 9; i++) pc.wb(D, buf + i, i < feed.name.length ? feed.name.charCodeAt(i) : 0); nameWas = null; m.ret(r, 4, 0); r.ax = 1; return; }   // (a random track to be shown: below)
    if (pick && Date.now() - pick.t < 3000 && x === '.trk' && /^[A-Z0-9_\-]{1,8}$/.test(pick.name)) {
      for (let i = 0; i < 9; i++) pc.wb(D, buf + i, i < pick.name.length ? pick.name.charCodeAt(i) : 0);
      pick = null; nameWas = null; m.ret(r, 4, 0); r.ax = 1; return;
    }
    const wasMenu = trackMenu; trackMenu = false; show = null;
    // (the click that opened it, held a moment longer, chose the first line of the list before it was seen)
    pc.mouseHold = true;
    postMessage({ type: 'filebox', on: x }); try { const ret = fsd(r, m, P, e); if ((r.ax & 0xFF) && x === '.trk') nameWas = null; return ret; } finally { trackMenu = wasMenu; postMessage({ type: 'filebox', on: '' }); }   // (for the page's Import box, the editor's tabs and a phone's Cancel, qol.js)
  }; }
  // A random track (trkrnd.js) on the track menu: shown as any track is, its sky, its overview and its name, by the menu's own way for a track just picked,
  // with no file: while the menu waits for a key it is told that More Tracks was pressed, its list answers at once (above), and what it then reads are the
  // bytes the page sent
  { const P0 = StuntsCode.P, D = StuntsCode.DSEG, tm = P0.run_tracks_menu, ic = P0.input_checking, mh = P0.mouse_multi_hittest, fr = P0.file_read_fatal, rm = P0.run_menu; let bp = -1, hit = -1;
    if (tm && ic && mh && fr && rm) {
      P0.run_tracks_menu = function (r, m, P, e) { const was = bp; bp = (r.sp - 2) & 0xFFFF; trackMenu = true; show = null; try { return tm(r, m, P, e); } finally { bp = was; trackMenu = false; show = feed = null; hit = -1; } };
      P0.input_checking = function (r, m, P, e) {
        const ret = ic(r, m, P, e); if (toTracks && r.bp === mainBp) { toTracks = false; r.ax = 0x0D; hit = 3; return ret; } if (r.bp !== bp || inEd) return ret;
        if (show) { feed = show; show = null; r.ax = 0x0D; hit = 0; }
        return ret;
      };
      P0.mouse_multi_hittest = function (r, m, P, e) { const ret = mh(r, m, P, e); if (hit >= 0 && (r.bp === bp || r.bp === mainBp)) { r.ax = hit; hit = -1; } return ret; };
      P0.file_read_fatal = function (r, m, P, e) {
        if (!feed) return fr(r, m, P, e); const f = feed, off = pc.rw(r.ss, (r.sp + 6) & 0xFFFF), seg = pc.rw(r.ss, (r.sp + 8) & 0xFFFF); feed = null;
        for (let i = 0; i < 1802; i++) pc.wb(seg, (off + i) & 0xFFFF, f.data[i]); m.ret(r, 4, 0); r.ax = off; r.dx = seg; postMessage({ type: 'shown', name: f.name });
      };
      P0.run_menu = function (r, m, P, e) { toTracks = false; mainBp = (r.sp - 2) & 0xFFFF; try { return rm(r, m, P, e); } finally { mainBp = -1; hit = -1; } };
    } }
  { const sf = StuntsCode.P.do_savefile_dialog; if (sf) StuntsCode.P.do_savefile_dialog = function (r, m, P, e) {
    if (inEd && (!nameWas || !pc.mem[nameAt()])) nameWas = pc.mem.slice(nameAt(), nameAt() + 9);   // (no name: "New" took it away, and none is to come back)
    postMessage({ type: 'filebox', on: 'save' }); try { const ret = sf(r, m, P, e); if (!r.ax) nameBack(); return ret; } finally { postMessage({ type: 'filebox', on: '' }); }
  }; }
  // (a line of text being typed, as long as it is: where its letters lie, and how many it takes; for the pad's keyboard, qol.js)
  { const rl = StuntsCode.P.call_read_line; if (rl) StuntsCode.P.call_read_line = function (r, m, P, e) {
    postMessage({ type: 'line', line: { at: (StuntsCode.DSEG << 4) + pc.rw(r.ss, (r.sp + 4) & 0xFFFF), n: pc.rw(r.ss, (r.sp + 6) & 0xFFFF) } }); try { return rl(r, m, P, e); } finally { postMessage({ type: 'line', line: null }); }
  }; }
  { const sd = StuntsCode.P.show_dialog; if (sd) StuntsCode.P.show_dialog = function (r, m, P, e) { postMessage({ type: 'box', on: true }); try { return sd(r, m, P, e); } finally { postMessage({ type: 'box', on: false }); } }; }
  // Q on the page: the race back a second a press, the way the game's own Replay Menu does it: rewound in the replay
  // (the state kept nearest before, then the recorded keys driven again to the frame, as restore_gamestate and
  // update_gamestate do when a replay is wound back), then "Continue Driving" from there, as that menu does
  // (loc_244A7: the recording ends there, the replay off). The original's own code throughout: the state after is
  // the one the race had then. Only while driving, inside the race routine
  { const ug = StuntsCode.P.update_gamestate; if (ug && StuntsCode.P.restore_gamestate) StuntsCode.P.update_gamestate = function (r, m, P, e) {
    if (rewindAsk && !pc.rw(D, SY.state + StuntsCode.STRUCTS.GAMESTATE.fields.game_frame)) rewindAsk = 0;   // (on the line, before the clock runs: nothing to wind back)
    if (!rewindAsk || !inRun || rewinding || pc.rb(D, SY.game_replay_mode) !== 0) return ug(r, m, P, e);
    const back = rewindAsk; rewindAsk = 0;
    rewind(r, m, P, back);
    m.ret(r, 4, 0);   // (this frame's update not made: the race carries on from the frame rewound to)
  }; }
  { const rg = StuntsCode.P.run_game; if (rg) StuntsCode.P.run_game = function (r, m, P, e) { const was = runBp; runBp = (r.sp - 2) & 0xFFFF; inRun++; lastUF = null; postMessage({ type: 'race', live: !pc.rb(D, SY.idle_expired) && !pc.rw(D, SY.gameconfig + StuntsCode.STRUCTS.GAMEINFO.fields.game_recordedframes) }); try { return rg(r, m, P, e); } finally { inRun--; runBp = was; restartAt = 0; postMessage({ type: 'menu' }); } }; }   // (inside the race routine: the only place a picture may be drawn again, and only one of this race's)
  { const rm = StuntsCode.P.run_menu; if (rm) StuntsCode.P.run_menu = function (r, m, P, e) { pc.mouseHold = true; postMessage({ type: 'menu' }); return rm(r, m, P, e); }; }   // (out of a race: the next one is a new one; a restart never leaves the race routine: hires-surprise.js)
  // The game waits by asking, over and over, what the timer says (or whether the screen is in its retrace): a real PC had
  // nothing else to do, here it held a whole core at work, menus and pauses too, and a laptop slowed down all over (issue 37).
  // Asked over 200 times within a millisecond, which no real work does, the worker sleeps until the timer's next tick (4 ms at
  // most). Not on the game's key and mouse checks: slept there, a key went unseen
  // (Enter on the title). (k[1037]: tenths of ms slept, to measure)
  const sleepW = new Int32Array(keys, 4 * 1036, 2);
  const sleepToTick = cap => { if (pc.inIrq) return; const ms = Math.min(cap, pc.nextTick - performance.now()); if (ms > 0.25) { Atomics.wait(sleepW, 0, 0, ms); Atomics.add(sleepW, 1, Math.round(ms * 10)); } pc.budget = Math.min(pc.budget, 8); };   // (budget: the timer looked at straight after the sleep, not 4000 jumps on: the two 1990 versions drew one picture over 1400 times a second)
  // The race itself, between one picture and the next: run_game asks memory alone, over and over, whether the timer has moved the
  // clock on (elapsed_time2 past state.game_frame), and calls nothing meanwhile, so none of the waits here saw it: a core stood
  // at work through every race, and on a computer whose graphics chip shares the processor's power and heat that is taken from
  // the picture. Seen where the machine looks for its interrupts (poll, every 4000 jumps back): the race routine's own frame, no
  // call made since the last look, the clock where the picture is. It sleeps to the timer's next tick, and looks again at once.
  // (over: how late this system wakes a sleeper, learned as it goes, a coarse timer several ms: woken that much earlier)
  { const hook = pc.hook, ET = SY.elapsed_time2, GF = SY.state + 320; let mark = -1, over = 0;
    if (ET != null) pc.hook = (now, r) => {
      hook(now, r);
      if (!inRun || inUF || !r || r.bp !== runBp || pc.keys.length) { mark = -1; return; }
      const idle = pc.marker === mark && pc.rw(D, ET) === pc.rw(D, GF); mark = pc.marker;
      if (!idle || !pc.nextTick) return;
      const t = performance.now(), ms = Math.min(12, pc.nextTick - t - over);
      if (ms < 0.25) { over *= 0.98; return; }
      Atomics.wait(sleepW, 0, 0, ms); const late = performance.now() - t - ms;
      over += (Math.max(0, Math.min(10, late)) - over) * (late > over ? 0.3 : 0.05); Atomics.add(sleepW, 1, Math.round(ms * 10)); pc.budget = 8;
    };
  }
  // (the screen's retrace, on 1.2 ms of every 14.3 (dos.js, port 0x3DA): not slept past, or a wait for it missed it and took
  // several: the worker sleeps then only until it next goes on or off)
  { let at = 0, n = 0;
    const idle = retrace => {
      if (++n < 200 || pc.inIrq) return;
      const t = performance.now();
      if (t - at < 1) {
        // (never past the timer's next tick: slept past, its ticks came late and some were dropped, and the music and loading slowed)
        let ms = pc.nextTick ? Math.min(4, pc.nextTick - pc.now()) : 0;
        if (retrace) { const ph = pc.now() % 14.3; ms = Math.min(ms, (ph < 1.2 ? 1.2 : 14.3) - ph + 0.05); }
        if (ms > 0.25) { Atomics.wait(sleepW, 0, 0, ms); Atomics.add(sleepW, 1, Math.round(ms * 10)); }
      }
      at = performance.now(); n = 0;
    };
    { const f = StuntsCode.P.video_get_status; if (f) StuntsCode.P.video_get_status = function (r, m, P, e) { idle(true); return f(r, m, P, e); }; }
    for (const nm of ['timer_get_counter', 'timer_get_delta', 'timer_custom_delta', 'timer_compare_dx']) {
      const f = StuntsCode.P[nm]; if (f) StuntsCode.P[nm] = function (r, m, P, e) { idle(false); return f(r, m, P, e); };
    } }
  // The results screen sets its black before it switches to the small font, so the opponent's words take the small font's
  // last colour: in the original, black from the opponent menu, which every race against an opponent went through first. With
  // the opponent remembered from the last visit that menu may never open, and the font's own colour (3, the photo's
  // background) showed: Skid's words in teal (issue 29). The small font set black first, as the opponent menu leaves it.
  { const eh = StuntsCode.P.end_hiscore; if (eh && SY.fontnptr != null) StuntsCode.P.end_hiscore = function (r, m, P, e) {
    const off = pc.rw(D, SY.fontnptr), seg = pc.rw(D, SY.fontnptr + 2);
    if (seg) { pc.ww(seg, off, 0); pc.ww(seg, (off + 2) & 0xFFFF, 0); }
    return eh(r, m, P, e);
  }; }
  StuntsCode.P.update_frame = function (r, m, P, e) {
    Atomics.add(k, 1030, 1);
    lastUF = [pc.rw(r.ss, (r.sp + 4) & 0xFFFF), pc.rw(r.ss, (r.sp + 6) & 0xFFFF), ...og ? [0, 2].map(i => Atomics.load(new Int32Array(og), i)) : [0, 0]];   // (its two arguments, its look and what was asked for by then, for a picture drawn again: see above)
    const inIntro = pc.rb(D, SY.game_replay_mode) === 1 && pc.rb(D, SY.byte_4393C) !== 0, gf = pc.rw(D, SY.state + 320);
    // (issue 32: in the original look the drive out of the truck is seen from the driver's seat, as in 1990; on the line the chase
    // camera, which the page then changes for the player's own)
    const ogNow = !!og && Atomics.load(new Int32Array(og), 0) === 1;
    if (!inIntro) { if (intro && intro.seat && pc.rb(D, SY.cameramode) === 0) pc.wb(D, SY.cameramode, 2); intro = null; }
    else if (!intro) { intro = { gf, sent: false, seat: ogNow }; if (ogNow) pc.wb(D, SY.cameramode, 0); }
    else if (((gf - intro.gf) & 0xFFFF) >= 2) {
      if (!intro.told) { intro.told = true; tellPrefs(); }
      if (!intro.sent && !ogNow) { intro.sent = true; pc.keyEvent(0x39, 1, 0x20); pc.keyEvent(0x39, 0, 0); }   // (OG mode: the drive out of the truck plays, as the original's, till H: the HD look has no picture of it, hires-capture.js)
    }
    // (in a race the game draws its picture as fast as it can while its timer moves the cars 20 times a second: drawn again with
    // the cars where they were, the same picture; here that held a core at work, issue 37. Not moved since: first the next tick)
    if (gf === lastGF) sleepToTick(12); lastGF = gf;
    inUF++; try { return uf(r, m, P, e); } finally { inUF--; ufAt = performance.now(); }
  };
  postMessage({ type: 'running' });
  try { pc.start(args || []); postMessage({ type: 'exit', code: pc.r.ax }); }
  catch (err) {
    if (!(err instanceof HostExit)) { console.error(err); postMessage({ type: 'error', message: String(err && err.stack || err) }); }
  }
};
