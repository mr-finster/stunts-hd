// The Effects menu: the HD view's effects one by one (issue 41), e.g. the sharp picture with the original's explosion, or
// no shadows on a slow graphics chip. Opened with E (in the HD look, not while the game reads typed text; a race is
// paused under it, as when the page loses the focus) or by its button on the game's Options screen, below the Wheel's;
// worked with the mouse, a finger, the keys (arrows, Enter, Esc or E again) or a gamepad (its right stick pressed in opens it; d-pad, A, B; its shoulder
// buttons turn the pages). It stands at the picture's side, so what a switch changes shows beside it, at once: a paused
// race is drawn all the while. Each switch is live but Smooth edges (the WebGL context's own) and MT-32 music: after a
// reload, offered there; kept as JSON in localStorage 'stunts-fx'; the address's switches (?noshadow, ?norefl, ?full)
// still win, and show as fixed.
// Its look is the game's own replay panel: grey stone, green buttons, black displays with teal letters, the red box
// round what is chosen; drawn with the page's kit (ui.js) in one small canvas, shown larger, with plain see-through
// elements over it for the pointer, the focus and screen readers.
// Uses the page's globals: view, mem, ogI, key, fit, res, hud, OG_MODE, typing, hudFont, hudText, SOUND, actx, stuntsCard (main.js), StuntsUI (ui.js) and stuntsFx (hires-view.js).
'use strict';
(function () {
  const FX = window.stuntsFx;
  if (!FX || !view || !view.modern) return;   // (the HD view only: ?classic, ?lowres have none of these)
  const D = StuntsCode.DSEG << 4, S = StuntsCode.SYM, Q = location.search;
  const racing = () => view.raceView && performance.now() - (view.lastFrame || 0) < 400 && mem[D + S.game_replay_mode] === 0;
  const save = () => { try { localStorage.setItem('stunts-fx', JSON.stringify(FX)); } catch (_) {} };
  const HAS_ROMS = (() => { try { return localStorage.getItem('stunts-mt32-roms') === '1'; } catch (_) { return false; } })(), MT0 = !!(window.stuntsMt32 && stuntsMt32.on), MTNO = SOUND === 'ad' && !/[?&]adlib\b/.test(Q) && (!!FX.mt32 || /[?&]mt32\b/.test(Q)), failed = () => MT0 && /^failed/.test(stuntsMt32.state);   // (MTNO: asked for as the page began, and it does not play; failed: begun with, and then its emulator would not)
  const AA0 = FX.aa, low = () => window.stuntsFxLow ? window.stuntsFxLow() : 0;
  const SLOW = 'Off for now: the computer fell behind. Press to try again.', LITE_M = /[?&]lite\b/.exec(Q), NOHOUR = 'Not with this address\'s look.';

  // ---- what is in it ----
  // Pages of rows. A row: its name, its key in FX (what each is as the game comes: stuntsFxDef, hires-view.js), one line on what it does, what it
  // costs (0 nothing, 1 a little, 2 some, 3 a lot), brief: that line where the display is small, url: the address's switch that overrules it (and the value it forces),
  // lite: what ?lite holds off (while this says so); then: what follows a change, note: a word on its state now; held:
  // chosen, but off by itself (shown off, one press brings it back; why: the reason, when it is not a slow computer); now: what it is till a reload.
  // A row with of: a choice, [value, name, line, brief: as a row's, where the line is a long one]; its picture: PIC
  const PAGES = [
    { name: 'Scene', icon: 'scene', text: 'Ray tracing by the time of day, and the weather.', rows: [
      { label: 'Ray tracing', k: 'hour', url: /[?&]hour=(\w+)/, note: () => !view.hourCan() ? NOHOUR : StuntsLight.want(FX) === 'original' && StuntsWeather.want(FX) !== 'clear' ? L.small ? 'In this weather: midday.' : 'In any weather but Clear: midday\'s light.' : '', of: [
        ['original', 'Off', 'The plain HD look, in the game\'s own light and clear weather.', 'The game\'s own light, clear weather.'],
        ['day', 'Midday', 'A high sun, a clear blue sky, cool shade.'],
        ['sunset', 'Sunset', 'A low sun, long shadows, a pink sky.'],
        ['dusk', 'Dusk', 'The sun just gone, a last glow in the sky.'],
        ['night', 'Night', 'Stars, lit windows and headlights.']] },
      { label: 'Weather', k: 'weather', url: /[?&]weather=(\w+)/, note: () => !view.hourCan() ? NOHOUR : L.small ? 'Looks only: drives the same.' : 'Looks only: the car drives the same.', of: [
        ['clear', 'Clear', 'A dry road under an open sky.'],
        ['cloudy', 'Cloudy', 'The sky closed over, soft shade.'],
        ['rain', 'Rain', 'Falling rain and a wet road.'],
        ['fog', 'Fog', 'The track fades into the mist ahead.'],
        ['snow', 'Snow', 'Falling snow and a white land.'],
        ['storm', 'Storm', 'Black clouds, hard rain and lightning.']] },
      // (one line, its choice between two arrows)
      { label: 'Each race', k: 'each', line: true, url: /[?&]each=(\w+)/, note: () => !view.hourCan() ? NOHOUR : SU.note(L.small), of: [
        ['same', 'The same', 'Every race at the hour and in the weather chosen above.', 'All races as chosen above.'],
        ['surprise', 'Surprise', 'Another hour and other weather each time you race.', 'Another hour and weather each time.'],
        ['pass', 'Day passes', 'Midday, then sunset, dusk and night: an hour on with every race.', 'An hour on with every race.']] },
    ] },
    { name: 'Looks', icon: 'looks', text: 'What the world is made of.', rows: [
      { label: 'Detailed models', k: 'detail', cost: 1, text: 'More to see on the buildings and pieces of the track.' },
      { label: 'Shadows', k: 'shadows', cost: 2, text: 'Shadows of cars, trees and track.', url: /[?&]noshadow\b/, forced: false, held: () => low() >= 2 },
      { label: 'Road reflections', k: 'road', cost: 3, text: 'Roads mirror track and cars.', url: /[?&]norefl\b/, forced: false, lite: () => !FX.full, held: () => low() >= 1,
        note: () => { if (!view.hourCan()) return NOHOUR; const p = SU.wants(FX); return p.hour === 'original' && p.weather === 'clear' ? 'Only with Ray tracing on.' : ''; } },
      { label: 'Water reflections', k: 'refl', cost: 2, text: 'Water mirrors sky, track and cars.', url: /[?&]norefl\b/, forced: false, lite: () => !FX.full, held: () => low() >= 1 },
      { label: 'Moving water', k: 'waves', cost: 1, text: 'Small waves run over the water.',
        note: () => { const p = SU.wants(FX), plain = !view.hourCan() || p.hour === 'original' && p.weather === 'clear'; return FX.waves && plain && (!FX.refl || low() >= 1 || /[?&]norefl\b/.test(Q)) ? 'Needs Water reflections on.' : ''; } },   // (by an hour's light, or in a weather, they show in the sky and the light on the water too)
      { label: 'Clouds with depth', k: 'sky3d', cost: 1, text: 'Solid clouds that move past as you drive.', url: /[?&]noclouds3d\b/, forced: false,
        note: () => !FX.sky3d && view.hourCan() && (StuntsWeather.WX[StuntsWeather.want(FX)] || {}).deck ? L.small ? 'This weather keeps its own.' : 'This weather keeps clouds of its own.' : '' },
    ] },
    { name: 'Action', icon: 'crash', text: 'What happens as you drive and crash.', rows: [
      { label: 'HD explosions', k: 'boom', cost: 1, text: 'Fire and smoke in full detail. Off: the game\'s own.', then: () => { Atomics.store(ogI, 3, FX.boom ? 0 : 1); if (view.raceView && view.boomFx && Object.values(view.boomFx.cars || {}).some(Boolean)) Atomics.add(ogI, 2, 1); } },   // (off: the original's own, hires-capture.js; after a crash the paused picture asked for once more, as H does)
      { label: 'Car crumpling', k: 'crumple', cost: 0, text: 'The car\'s body bends where it was hit.' },
      { label: 'Dust and tyre smoke', k: 'dust', cost: 1, text: 'What the wheels throw up on dirt, grass and in a skid.' },
    ] },
    { name: 'Speed', icon: 'speed', text: 'Speed and sharpness: how smooth and how fine the picture is.', rows: [
      { label: 'Full resolution', k: 'full', cost: 3, text: 'Every dot of your screen, always. Slow on a big one.', url: /[?&]full\b/, forced: true, then: () => fit() },
      // (a fast screen: every refresh drawn, twice the pictures and about twice the power, or every other; main.js resTick)
      { label: 'Full refresh rate', k: 'fast', cost: 2, text: 'Smoother on a fast screen, but uses more power.', forced: false, lite: () => true, then: () => { res.fast = FX.fast; res.fastAt = 0; res.fastHold = 60000; },
        held: () => res.disp < 10 && !res.fast && !PHONE, note: () => PHONE ? 'Not used on phones.' : res.disp >= 10 ? 'Your screen is not a fast one.' : '' },
      // (effects switched off by themselves while the computer can't keep up, hires-view.js fxLow; any change here starts afresh. The
      // resolution goes down before them, with this off too: main.js resTick. With Full resolution neither does)
      { label: 'Lower when slow', k: 'auto', cost: 0, text: 'When the game stutters, turns off reflections, then shadows. Sharpness goes first, on or off.', brief: 'On a stutter: reflections off, then shadows.', note: () => fullRes() ? 'Not with Full resolution on.' : '' },
      { label: 'Smooth edges', k: 'aa', cost: 1, text: 'No stair steps along the edges.', now: () => AA0 },   // (antialiasing, the WebGL context's own: only a new one changes it)
    ] },
    // (the Roland MT-32's music in place of the sound card's, once your two ROM files are kept in this browser (dropped on the
    // page, qol.js): the game picks its sound driver as it starts, so after a reload. Issue 13)
    { name: 'Sound', icon: 'sound', text: 'The music and the sounds.', rows: [
      // (which sound card plays: our own, or the AdLib as it was; at once, no reload: main.js, stuntsCard)
      { label: 'New sound card', k: 'card', cost: 1, text: 'Fuller music and sounds, made from the game\'s own notes. Off: the AdLib sound of 1990.', brief: 'Off: the AdLib of 1990.', url: /[?&]adlib\b/, forced: false,
        then: () => { if (SOUND === 'ad' && actx) stuntsCard.play(); }, held: () => SOUND === 'ad' && !!stuntsCard.error, why: 'It could not play here: the AdLib does.', note: () => failed() ? 'The MT-32 could not play.' : MT0 ? 'Not used: the MT-32 plays.' : !SOUND || SOUND === 'pc' ? 'Not used: no sound at all.' : '' },
      ...(HAS_ROMS ? [{ label: 'MT-32 music', k: 'mt32', cost: 0, text: 'Roland MT-32 music and sounds, from your own ROMs.', url: /[?&]adlib\b/.test(Q) ? /[?&]adlib\b/ : /[?&]mt32\b/, forced: !/[?&]adlib\b/.test(Q), now: () => MT0 || MTNO && !!FX.mt32, held: () => MTNO || failed(), why: 'Can\'t play: files missing or bad.' }] : []),   // (?adlib wins over ?mt32: main.js)
    ] },
  ];
  // (a gamepad's rumble, carfeel.js: there once a pad that has one was used)
  const RUMBLE = { label: 'Rumble', k: 'rumble', cost: 0, text: 'The gamepad shakes in a crash, as you land, on grass and on kerbs.', brief: 'The gamepad shakes as you drive.' };
  const ROWS = PAGES.flatMap(p => p.rows).concat(RUMBLE), SU = StuntsSurprise, feels = () => { const l = PAGES.find(p => p.name === 'Action').rows; return !!window.StuntsFeel && StuntsFeel.can && !l.includes(RUMBLE) && !!l.push(RUMBLE); };
  for (const r of ROWS) r.def = window.stuntsFxDef[r.k];
  const fixed = r => { const m = r.url && r.url.exec(Q) || r.lite && r.lite() && LITE_M; return !m ? null : r.of ? (r.of.some(o => o[0] === m[1]) ? m : null) : m; };
  const val = r => { const m = fixed(r); return !m ? (r.k === 'hour' ? StuntsLight : r.k === 'weather' ? StuntsWeather : { want: () => FX[r.k] }).want(FX) : r.of ? m[1] : r.forced; };
  const waits = r => !!r.now && !fixed(r) && !!FX[r.k] !== r.now();   // (chosen, and seen after a reload)
  const held = r => !r.of && val(r) && !!r.held && r.held();
  // The change, on the view. One that needs new shaders (ray tracing or a weather for the first time, or off again: hourSlow) takes the graphics chip a
  // moment, up to some seconds on a slow one, with the old look still on the screen, or a race's picture standing: a small sign in the middle says so.
  // It is on the screen before the work begins (that may hold the page up), and shows itself only a fifth of a second later, so a quick chip never
  // flashes it; its stripes move by themselves (css), whatever the page is busy with
  let sign = null, stage = 0;
  function apply() {
    if (stage === 1) return; if (!view.hourSlow || !view.hourSlow()) { if (!stage) hush(); view.applyFx(); return; }
    stage = 1; wait(); const from = performance.now(); let calm = 0;
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => {
      stage = 2; view.applyFx(); const look = t => { if (stage !== 2) return; calm = view.hourDone() ? calm + 1 : 0; if (calm > 2 || t - from > 15000) { stage = 0; hush(); } else requestAnimationFrame(look); }; requestAnimationFrame(look); })));
  }
  function hush() { if (sign) sign.box.remove(); }
  function wait() {
    if (!UI.ready()) return;
    if (!sign) {
      const box = document.createElement('div'), bar = document.createElement('div'), run = document.createElement('div'), css = document.createElement('style'), p = UI.sign(); box.id = 'fxwait'; bar.appendChild(run); box.append(p.el, bar); sign = { box, bar, run, p };
      css.textContent = '@keyframes fxwaits { from { opacity: 0 } to { opacity: 1 } } @keyframes fxrun { to { transform: translateX(var(--s)) } } #fxwait { position: fixed; z-index: 9; pointer-events: none; animation: fxwaits .1s .2s both } #fxwait > div { position: absolute; overflow: hidden } #fxwait > div > div { position: absolute; top: 0; bottom: 0; right: 0; animation: fxrun .7s linear infinite; will-change: transform }'; document.head.appendChild(css);
    }
    const { box, bar, run, p } = sign, r = document.getElementById('gl').getBoundingClientRect(), v = r.width ? r : document.getElementById('screen').getBoundingClientRect(), u = Math.max(1, Math.round(v.height / 270 * 2) / 2);
    p.show([view.hourOf().h === 'original' ? 'Loading' : 'Loading ray tracing', ' '], u); const w = p.w * u, h = p.h * u, d = 7 * u;   // (the menu's yellow and black stripes, in the sign's second line)
    box.style.cssText = `width: ${w}px; height: ${h}px; left: ${Math.round(v.left + (v.width - w) / 2)}px; top: ${Math.round(v.top + (v.height - h) / 2)}px`;
    bar.style.cssText = `left: ${d}px; right: ${d}px; top: ${17 * u}px; height: ${5 * u}px`;
    run.style.cssText = `left: ${-16 * u}px; --s: ${16 * u}px; background: repeating-linear-gradient(115deg, #cec200 0 ${7.25 * u}px, #1c1c1c ${7.25 * u}px ${14.5 * u}px)`;
    (dlg.open ? dlg : document.body).appendChild(box);
  }
  // A weather needs an hour's light: Ray tracing off clears the weather, and a weather chosen with it off brings midday (its
  // light was there all the same, with Off still marked). What follows a choice: [key, value, seen], or null; by what is saved
  // as well as by what shows (Each race can show another); seen: what shows is to change too
  const pair = (k, v) => {
    const o = ROWS.find(r => r.k === (k === 'hour' ? 'weather' : 'hour')); if (fixed(o)) return null;
    if (k === 'hour' && v === 'original') return val(o) !== 'clear' || FX.weather !== 'clear' ? ['weather', 'clear', val(o) !== 'clear'] : null;
    return k === 'weather' && v !== 'clear' && (val(o) === 'original' || !StuntsLight.HOURS[FX.hour]) ? ['hour', 'day', val(o) === 'original'] : null;
  };
  if (!StuntsLight.asked && !StuntsWeather.asked && !StuntsLight.HOURS[FX.hour] && StuntsWeather.WX[FX.weather] && FX.weather !== 'clear') { FX.hour = 'day'; save(); }   // (kept so from an earlier visit)
  let undo = null;   // (after Everything back: what it was, until another change)
  function set(r, v, all) {
    if (fixed(r) || (all ? FX[r.k] : val(r)) === v && !(v && held(r))) return false;   // (switched on again what is off by itself: the choice stays, it is tried anew)
    FX[r.k] = v; if (all) return true;
    const p = pair(r.k, v); if (p) FX[p[0]] = p[1];
    undo = null; FX.low = 0; save(); SU.chose(r.k, v); if (p && p[2]) SU.chose(p[0], p[1]); apply(); if (r.then) r.then(); return true;
  }
  function back() {   // everything as the game comes; pressed again: as it was
    const race = undo && undo.race, to = undo || Object.fromEntries(ROWS.map(r => [r.k, r.def])), was = Object.assign(Object.fromEntries(ROWS.map(r => [r.k, FX[r.k]])), { race: SU.now });
    const ch = ROWS.filter(r => set(r, to[r.k], true)); undo = undo ? null : was;
    FX.low = 0; save(); for (const r of ch) SU.chose(r.k, FX[r.k]); if (race) SU.now = race; apply();   // (Each race on: the race's own hour and weather again, not the menu's)
    for (const r of ch) if (r.then) r.then();
  }
  const asCame = () => ROWS.every(r => fixed(r) || FX[r.k] === r.def);

  // ---- the art: the kit's (ui.js), and the choices' little pictures ----
  const UI = StuntsUI, { COL, ICON, long, lines } = UI, { black: K, green: G, greenLight: GL, greenDark: GD, yellow: YEL, white: WH } = COL;
  const art = UI.sheet(), { cv, c, box, round, panel, sunk, display, title, rule, press, tab, toggle, arrow, icon, faint, mark, ring, hover, text } = art;
  // the choices' pictures: one bit of country, the road into it, under each sky. (bands: the sky's colours, top to bottom,
  // each into the next in a pattern of dots, as pictures were in 256 colours)
  const PIC = {
    original: { sky: ['#55dfff', '#55ffff'], hill: '#75cf75', land: '#246b1f', road: '#4a4a4a', cloud: ['#fff', 5, 3, 25, 6] },
    day: { sky: ['#4a78dc', '#7ea4f0', '#c0d4fa'], hill: '#6fae58', land: '#3c8a34', road: '#5a5a6c', sun: ['#fffbd0', .74, .2, 3] },
    sunset: { sky: ['#5c4c9c', '#a868a8', '#f08070', '#ffb860'], hill: '#5c3c68', land: '#6c6420', road: '#54405c', sun: ['#fff0a0', .66, .52, 4] },
    dusk: { sky: ['#181848', '#442a70', '#94406c', '#dc6c48'], hill: '#281a40', land: '#1c3428', road: '#2c2846' },
    night: { sky: ['#02041a', '#081038', '#142860'], hill: '#101a38', land: '#0c2c28', road: '#242a4c', stars: 1 },
    clear: { sky: ['#4a86e8', '#8cbcff'], hill: '#75bf62', land: '#2f7c2a', road: '#545460', sun: ['#fff8b0', .74, .24, 3] },
    cloudy: { sky: ['#8a94a4', '#b4bcc8'], hill: '#64905c', land: '#34682f', road: '#50525a', over: 1 },
    rain: { sky: ['#38404e', '#5c6878'], hill: '#40604c', land: '#234c2c', road: '#4c5870', rain: 1 },
    fog: { sky: ['#a8b0b0', '#ccd2d0'], hill: '#b4bebc', land: '#7c9684', road: '#868c90', fog: 1 },
    snow: { sky: ['#8494ac', '#b8c6d6'], hill: '#c8d6e4', land: '#eef4fa', road: '#8890a0', snow: 1 },
    storm: { sky: ['#30364c', '#525a74', '#8c92a4'], hill: '#24403c', land: '#1a3a26', road: '#3c4254', storm: 1 },
  };
  function picture(name, X, Y, w, h) {
    const p = PIC[name], hz = Math.round(h * .6), n = p.sky.length - 1, dot = (x, y, col) => { if (x >= 0 && y >= 0 && x < w && y < h) box(X + x, Y + y, 1, 1, col); };
    for (let y = 0; y < hz; y++) { const f = y / (hz - 1) * n; for (let x = 0; x < w; x++) dot(x, y, p.sky[Math.min(n, Math.floor(f + [.125, .625, .875, .375][(x & 1) + 2 * (y & 1)]))]); }
    const disc = (cx, cy, r, col) => { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + 1) dot(cx + x, cy + y, col); };
    if (p.stars) { for (const [x, y] of [[.1, .12], [.24, .34], [.36, .1], [.5, .26], [.62, .42], [.92, .4], [.9, .08], [.14, .46]]) dot(Math.round(w * x), Math.round(h * y), '#dfe6ff'); }
    if (p.sun) disc(Math.round(w * p.sun[1]), Math.round(h * p.sun[2]), p.sun[3], p.sun[0]);
    const puff = (x, y, l, col) => { box(X + x, Y + y, Math.min(l, w - x), 2, col); box(X + x + 2, Y + y - 1, Math.max(0, Math.min(l - 4, w - x - 2)), 1, col); };
    if (name === 'original') { puff(3, 4, 11, WH); puff(w - 13, 7, 9, WH); }
    if (p.over) { puff(0, 3, 15, '#d8dee6'); puff(10, 7, 17, '#e6eaf0'); puff(w - 13, 3, 13, '#cdd4de'); puff(2, 10, 9, '#747e90'); puff(w - 11, 9, 10, '#747e90'); }
    if (p.rain || p.snow) { puff(0, 1, 16, p.rain ? '#242a36' : '#76869e'); puff(13, 2, w - 14, p.rain ? '#2c3442' : '#6c7c94'); }
    if (p.storm) {   // (a dark cloud, deeper on a taller picture, and a bolt out of it down to the hills)
      const d = Math.round(h * .07); for (let y = 0; y < d; y++) box(X, Y + y, w, 1, '#0e1018');
      puff(0, d + 1, 15, '#0e1018'); puff(11, d + 1, w - 12, '#0e1018'); puff(4, d + 3, 13, '#161a26'); puff(w - 13, d + 3, 10, '#1e2332');
      const y0 = Math.min(d + 3, Math.round(h * .22)), n = Math.round(h * .66) - y0, z = Math.min(9, n + 2), cx = Math.round(w * .6);
      for (let i = 0; i <= n; i++) { const f = i / n, x = Math.round(cx - (f < .5 ? f * z : (f - .5) * z + 1)); dot(x, y0 + i, '#ffd840'); dot(x + 1, y0 + i, '#fffbd0'); if (f >= .38 && f <= .5) for (let q = 2; q < 5; q++) dot(x + q, y0 + i, '#ffd840'); }
    }
    for (let x = 0; x < w; x++) { const t = Math.round(h * .16 * (Math.sin(x / w * 7 + 2) * .5 + Math.sin(x / w * 15) * .25 + .55)); if (t > 0) box(X + x, Y + hz - t, 1, t, p.hill); }
    box(X, Y + hz, w, h - hz, p.land);
    for (let y = hz; y < h; y++) { const f = (y - hz + .6) / (h - hz), r = Math.max(1, Math.round(f * w * .3)); box(X + (w >> 1) - r, Y + y, 2 * r, 1, p.road); if (y > hz && ((y - hz) >> 1) % 2) box(X + (w >> 1) - 1, Y + y, f > .5 ? 2 : 1, 1, name === 'snow' || name === 'fog' ? '#f0f0c0' : YEL); }
    if (name === 'night') for (let y = hz + 1; y < h; y++) for (let x = 0; x < w; x++) if (Math.abs(x + .5 - w / 2) < 1 + (y - hz) * .75) dot(x, y, x === w >> 1 && ((y - hz) >> 1) % 2 ? YEL : '#7c7858');
    if (p.fog) for (let y = hz - 5; y < h; y++) for (let x = 0; x < w; x++) { const f = 1 - (y - hz + 1) / (h - hz) * .9; if (f > [.2, .7, .95, .45][(x & 1) + 2 * (y & 1)]) dot(x, y, '#ccd2d0'); }
    const N = Math.round(w * h / 26), px = i => Math.floor(i * w / N), py = (i, m) => 3 + Math.floor(i * .618034 % 1 * m);   // (scattered evenly, the same each time)
    if (p.rain) for (let i = 0; i < N; i++) { const x = px(i), y = py(i, h - 5); dot(x, y, '#a8c4e8'); dot(x - 1, y + 1, '#a8c4e8'); dot(x - 1, y + 2, '#7c98c0'); }
    if (p.snow) for (let i = 0; i < N; i++) { const x = px(i), y = py(i, h - 4); dot(x, y, y >= hz ? '#c4d2e2' : WH); }
  }

  // ---- where things stand, in dots; u: a dot's size on the page ----
  let u = 2, L = null, finger = false, page = 0, idx = 0, hot = null, over = null, down = -1;   // (over: the element the mouse is on; hot: which tab or picture that is; idx: the thing chosen, by either)
  function layout(rh, small, tap = 0, rows = 6) {   // (rh: a row's height; small: a phone, no title and Close beside the pages' buttons; tap: how many dots a finger needs)
    const W = small ? 208 : 204, X0 = small ? 5 : 7, IN = W - 2 * X0, l = { small, rh, w: W }, n = PAGES.length; let y = small ? 5 : 6;
    if (!small) { l.title = { x: X0, y, w: IN, h: 13 }; y += 17; }
    // (the pages' buttons: of one width where that holds their names, else each as its name needs)
    const cw = Math.max(19, tap), tw = small ? IN - cw - 2 : IN, th = small ? Math.max(28, tap) : 29, gap = 2, all = tw - gap * (n - 1), need = PAGES.map(p => long(p.name, UI.slim())), sum = need.reduce((a, b) => a + b), even = all / n >= Math.max(...need) + 9; let x = X0;
    l.tabs = PAGES.map((p, i) => { const w = i === n - 1 ? X0 + tw - x : Math.round(even ? all / n : need[i] + (all - sum) / n), b = { x, y, w, h: th }; x += w + gap; return b; });
    if (small) l.close = { x: W - X0 - cw, y, w: cw, h: th };
    y += th + 4; l.n = small ? rows : 7; l.body = { x: X0, y, w: IN, h: rh * l.n }; y += rh * l.n + (small ? 2 : 4);
    l.lcd = { x: X0, y, w: small ? IN - 44 : IN, h: small ? 33 : 49 };
    if (small) { l.back = { x: W - X0 - 41, y, w: 41, h: 33 }; y += 33 + 5; }
    else { y += 53; l.back = { x: X0, y, w: 62, h: 16 }; l.close = { x: W - X0 - 52, y, w: 52, h: 16 }; y += 16 + 7; }
    l.h = y; return l;
  }
  function fitMenu() {
    // (as large as leaves the race most of the picture: two fifths of its width at most, a third on a large one, half on a small one; dots of a
    // whole number of the screen's own, so every letter is even)
    const ww = innerWidth, wh = innerHeight, dpr = devicePixelRatio || 1, tall = ww < wh * 0.8, touch = matchMedia('(pointer: coarse)').matches;
    let best = null; finger = touch;
    // (a finger's 40 of the page's pixels for everything, with a row less where the screen is very low; only then smaller)
    for (const [tap, rows] of touch ? [[40, 6], [40, 5], [34, 6], [30, 6], [30, 5]] : [[0, 6]]) best = best || UI.dots(v => {
      const most = tall ? ww - 12 : v > (dpr > 1.5 ? 1.5 : 2) ? ww * (ww >= 1900 ? 1 / 3 : 0.415) : Math.max(ww * 0.415, Math.min(ww - 16, 416)), t = Math.ceil(tap / v);
      return [false, true].map(small => layout(Math.max(15, t), small, t, rows)).find(l => l.w * v <= most && l.h * v <= wh - (l.small ? 8 : 16));
    });
    if (!best) { const v = Math.max(1.25, Math.min(1.5, (ww - 12) / 208)); best = [v, layout(Math.max(15, touch ? Math.ceil(34 / v) : 15), true)]; }   // (no room for all of it: it scrolls)
    [u, L] = best; art.size(L.w, L.h, u);
    dlg.style.setProperty('--u', u + 'px'); dlg.classList.toggle('tall', tall);
  }
  const stops = () => [{ t: 'tabs' }, ...PAGES[page].rows.map(r => ({ t: 'row', r })), ...(PAGES[page].rows.some(waits) ? [{ t: 'reload' }] : []), { t: 'back' }, { t: 'close' }];
  // (a row's place: rows of pictures share what the page's one-line rows leave; more rows than there is room for: all a little lower)
  const tiles = r => !!r.of && !r.line, rowBox = i => { const b = L.body, R = PAGES[page].rows, nt = R.filter(tiles).length, rh = Math.min(L.rh, b.h / R.length), ht = nt ? (b.h - (R.length - nt) * L.rh) / nt : 0, at = q => Math.round(b.y + R.slice(0, q).reduce((h, r) => h + (tiles(r) ? ht : nt ? L.rh : rh), 0)), y = at(i); return { x: b.x, y, w: b.w, h: at(i + 1) - y }; };
  const tileBox = (i, j) => { const b = rowBox(i), n = PAGES[page].rows[i].of.length, w = (b.w - 4) / n; return { x: Math.round(b.x + 2 + j * w), y: b.y + 12, w: Math.round(w) - 1, h: b.h - 14 }; };
  const reloadBox = () => { const b = rowBox(PAGES[page].rows.length); return { x: b.x + 2, y: b.y + (L.small ? 1 : 3), w: b.w - 4, h: Math.max(16, L.rh - 2) }; };

  // ---- drawn ----
  let slide = null;   // (a switch on its way: its row and since when)
  function draw() {
    if (!L || !UI.ready()) return;
    const def = UI.wide(), sl = UI.slim(), P = PAGES[page], ST_ = stops(), at = ST_[idx] || ST_[0], now = performance.now();
    c.clearRect(0, 0, L.w, L.h); panel(0, 0, L.w, L.h);
    if (L.title) title(L.title, 'Effects');
    PAGES.forEach((p, i) => {
      const b = L.tabs[i], me = i === page; tab(b, p.name, p.icon, me);
      if (hot && hot.t === 'tab' && hot.i === i) hover(b);
    });
    if (at.t === 'tabs' && !UI.by.mouse) ring(L.tabs[page]);
    sunk({ x: L.body.x - 1, y: L.body.y - 1, w: L.body.w + 2, h: L.body.h + 2 }, COL.plate);
    // (few rows: the page's picture, large and faint, pressed into the plate under them)
    const left = P.rows.some(tiles) ? 0 : L.n - P.rows.length - (P.rows.some(waits) ? 1 : 0);
    if (left > 1) { const ic = ICON[P.icon], q = Math.min(4, Math.floor((left * L.rh - 6) / ic.length)), x = L.body.x + ((L.body.w - ic[0].length * q) >> 1), y = L.body.y + L.body.h - Math.round((left * L.rh + ic.length * q) / 2);
      faint(P.icon, x, y, q); }
    let red = null;
    P.rows.forEach((r, i) => {
      const b = rowBox(i), foc = at.r === r, fx = fixed(r);
      if (i) rule(b.x + 1, b.y - 1, b.w - 2);
      if (foc) box(b.x, b.y, b.w, b.h, COL.focus);
      if (r.line) {
        const o = r.of.find(q => q[0] === val(r)) || r.of[0], y = b.y + ((b.h - 8) >> 1), n = r.of.indexOf(o); text(r.label, b.x + 4, y, WH, def, K);
        const w = Math.max(...r.of.map(q => long(q[1], def))) + 6, x1 = b.x + b.w - 11, x0 = x1 - w - 9; text(o[1], (x0 + 8 + x1) >> 1, y, YEL, def, K, 'center');
        arrow(x0, y, -1, n > 0 ? G : '#525252'); arrow(x1, y, 1, n < r.of.length - 1 ? G : '#525252');
      } else if (r.of) {
        const v = val(r), o = r.of.find(q => q[0] === v) || r.of[0]; text(r.label, b.x + 4, b.y + 3, WH, def, K);
        text(o[1], b.x + b.w - 5, b.y + 3, fx ? '#c8c8c8' : YEL, def, K, 'right'); if (fx) icon('lock', b.x + b.w - 15 - long(o[1], def), b.y + 3, '#c8c8c8', K);
        r.of.forEach((q, j) => {
          const t = tileBox(i, j), me = q[0] === o[0], ph = t.h - 11;
          round(t.x, t.y, t.w, t.h, me ? WH : K, 1); box(t.x + 1, t.y + 1, t.w - 2, t.h - 2, me ? G : '#444'); if (me) { box(t.x + 1, t.y + 1 + ph, t.w - 2, 1, GL); }
          picture(q[0], t.x + 1, t.y + 1, t.w - 2, ph);
          if (fx && !me) box(t.x + 1, t.y + 1, t.w - 2, ph, 'rgba(76, 76, 76, .62)');   // (fixed by the address: the others out of reach)
          text(q[1], t.x + t.w / 2 - (r.of.length > 5 ? 1 : 0), t.y + ph + 2, me ? WH : fx ? '#8c8c8c' : '#d4d4d4', sl, me ? GD : 0, 'center');
          if (hot && hot.t === 'opt' && hot.i === i && hot.j === j && !fx) hover(t, 1);
        });
      } else {
        const y = b.y + ((b.h - 8) >> 1); text(r.label, b.x + 4, y, fx ? '#b8b8b8' : WH, def, K);
        let k = null; if (slide && slide.r === r) { const f = (now - slide.t) / 90; if (f < 1) k = val(r) ? f : 1 - f; else slide = null; }
        toggle(b.x + b.w - 33, b.y + ((b.h - 12) >> 1), val(r) && !held(r), { amber: held(r) || waits(r), held: held(r), fixed: fx, at: k });   // (amber: chosen, but off by itself, or on after a reload)
        const sign = fx ? 'lock' : waits(r) ? 'again' : held(r) ? 'warn' : null; if (sign) icon(sign, b.x + b.w - 36 - ICON[sign][0].length, y, fx ? '#c8c8c8' : YEL, K);
      }
      if (foc) red = b;
    });
    // (the row the keys are on; or the one under the mouse, but for a row of pictures, where the picture has the line)
    if (red && !UI.by.mouse) mark(red); else if (red && over && !tiles(at.r)) hover(red, 1);
    const put = (b, w, t, green) => { press(b, w, { green, down: down >= 0 && !!ST_[down] && ST_[down].t === t, focus: at.t === t && !UI.by.mouse }); if (at.t === t && over && UI.by.mouse) hover(b); };
    if (P.rows.some(waits)) put(reloadBox(), view.raceView ? 'Reload now (this race is lost)' : 'Reload now', 'reload', true);
    put(L.back, L.small ? undo ? ['Undo', 'reset'] : ['Reset', 'all'] : undo ? 'Undo reset' : 'Reset all', 'back');
    put(L.close, L.small ? '' : 'Close', 'close', true); if (L.small) icon('cross', L.close.x + ((L.close.w - 7) >> 1), L.close.y + ((L.close.h - 8) >> 1), WH, GD);
    tell(at, P, sl);
  }
  // the display: what the thing chosen does, what is up with it now, what it costs
  const RACE = new Set(['road', 'refl', 'waves', 'sky3d', 'boom', 'crumple', 'dust']), MAP = new Set(['hour', 'weather', 'each', 'detail', 'shadows']);   // (seen only in a race; and on the track screen too, the shadows in the showroom as well)
  function said(at, P) {
    let r = at.r, o = null, tx = '', note = '', cost = null, brief = '';
    if (hot && hot.t === 'opt') { r = P.rows[hot.i]; o = r.of[hot.j]; }
    if (r) {
      const m = fixed(r); if (r.of) o = o && !m ? o : r.of.find(q => q[0] === val(r)) || r.of[0];
      const of = t => t ? o[1] + ': ' + t[0].toLowerCase() + t.slice(1) : ''; tx = o ? of(o[2]) : L.small && r.brief || r.text; cost = o ? null : r.cost; brief = o ? of(o[3]) : r.brief;
      note = m && held(r) && r.why ? r.why : m ? L.small ? 'Fixed by the address.' : 'Fixed by the address (' + m[0].slice(1) + '). Take it out to choose here.' : waits(r) ? 'Changes after a reload.' : held(r) ? r.why || (L.small ? 'Off for now. Press to try.' : SLOW) : r.note ? r.note() : '';
      const race = view.raceView && !ends.at && !view.previewView, looks = r.k === 'weather' && !m && view.hourCan();   // (looks: the weather's word that it is only looks: this one before it)
      if ((!note || looks) && !race && (RACE.has(r.k) || MAP.has(r.k) && !view.previewView && !(r.k === 'shadows' && ends.at === 5))) note = L.small ? 'Seen in a race.' : 'You see this in a race.';   // (where nothing changes as it is chosen)
    } else if (at.t === 'tabs') { const p = hot && hot.t === 'tab' ? PAGES[hot.i] : P; tx = p.text; }
    else if (at.t === 'reload') tx = 'Starts the page again, with what you chose here.' + (view.raceView ? ' The race starts over.' : '');
    else if (at.t === 'back') tx = undo ? 'Puts back what you had chosen.' : asCame() ? 'Everything is as it came.' : 'Every switch and choice back to how it came.';
    else if (at.t === 'close') tx = 'Back to the game. What you chose is kept.';
    return { tx, note, cost, brief };
  }
  function tell(at, P, f) {
    const b = L.lcd, { tx, note, cost, brief } = said(at, P), room = b.w - 10, n = note ? lines(note, room, f) : []; let a = lines(tx, room, f); if (brief && a.length + n.length > (L.small ? 3 : 4)) a = lines(brief, room, f);   // (both have to fit: the note broke off in the middle)
    display(b);
    let y = b.y + (L.small ? 3 : 5);
    for (const [s, col] of [...a.map(s => [s, COL.teal]), ...n.map(s => [s, YEL])].slice(0, L.small ? 3 : 4)) { text(s, b.x + 5, y, col, f); y += 10; }
    if (cost != null && !L.small && a.length + n.length < 4) {   // (what it takes of the computer's time: bars)
      const yy = b.y + b.h - 13; text('Work for the computer', b.x + 5, yy, COL.tealDim, f);
      for (let i = 0; i < 3; i++) box(b.x + b.w - 60 + i * 9, yy + 1, 7, 6, i < cost ? ['#30b030', '#d0b020', '#e04020'][cost - 1] : '#262626');
      text(['none', 'little', 'some', 'a lot'][cost], b.x + b.w - 5, yy, COL.tealDim, f, 0, 'right');
    }
  }

  // ---- the page's part: a dialog, the canvas in it, and over it an element for each thing that can be chosen ----
  const css = document.createElement('style');
  css.textContent = `
    /* (at the right, half way up; upright screens: along the bottom. No dark over the rest: the race is there to be seen) */
    #fxmenu { border: 0; padding: 0; background: transparent; overflow: hidden auto; scrollbar-width: none; cursor: auto; outline: 0; max-width: 100vw; max-height: calc(100dvh - 4px);
      margin: auto max(calc(var(--u) * 6), env(safe-area-inset-right)) auto auto; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; }
    #fxmenu.tall { margin: auto auto max(6px, env(safe-area-inset-bottom)); }
    #fxmenu::backdrop { background: transparent; }
    #fxmenu .in { position: relative; }
    #fxmenu .hit { position: absolute; outline: 0; cursor: pointer; }
    #fxmenu .hit[aria-disabled=true] { cursor: default; }`;
  document.head.appendChild(css);
  const opener = UI.option('fxbtn', 'Effects', 'The HD effects, one by one (E)', 0, () => open());
  const dlg = document.createElement('dialog'); dlg.id = 'fxmenu'; dlg.setAttribute('aria-label', 'Effects');
  const inn = document.createElement('div'); inn.className = 'in'; const hits = document.createElement('div'); inn.append(cv, hits); dlg.appendChild(inn); document.body.appendChild(dlg);
  for (const ev of ['pointerdown', 'pointerup', 'pointermove', 'click']) dlg.addEventListener(ev, e => e.stopPropagation());   // (not the game's mouse)
  let built = '';
  // (for a finger the elements reach over the gaps round what is drawn, to 40 of the page's pixels)
  const reach = (b, x = 1, y = 2) => finger ? { x: b.x - x, y: b.y - y, w: b.w + 2 * x, h: b.h + 2 * y } : b;
  const reachTile = (i, j) => { if (!finger) return tileBox(i, j); const b = rowBox(i), w = (b.w - 4) / PAGES[page].rows[i].of.length; return { x: b.x + 2 + j * w, y: b.y + 8, w, h: b.h - 9 }; };
  const reachEnd = s => { const b = s.t === 'reload' ? reloadBox() : L[s.t]; if (!finger) return b; if (s.t === 'reload') { const r = rowBox(PAGES[page].rows.length); return { ...r, h: L.rh }; } if (L.small) return reach(b, 1, s.t === 'close' ? 2 : 0); const y = L.lcd.y + L.lcd.h; return { x: b.x - 4, y, w: b.w + 8, h: L.h - y }; };
  function build() {   // the elements over the picture, made again when the page of it or the size changes
    const st = stops(), k = page + '|' + st.length + '|' + u + '|' + L.h; if (built !== k) {
      built = k; hits.textContent = '';
      const el = (b, i, role, label, j) => { const e = document.createElement('div'); e.className = 'hit'; e.tabIndex = -1; e.dataset.i = i; if (j != null) e.dataset.j = j; if (role) e.setAttribute('role', role); if (label) e.setAttribute('aria-label', label);
        e.style.cssText = `left:${b.x * u}px;top:${b.y * u}px;width:${b.w * u}px;height:${b.h * u}px`; hits.appendChild(e); return e; };
      st.forEach((s, i) => {
        if (s.t === 'tabs') { PAGES.forEach((p, j) => el(reach(L.tabs[j]), i, 'tab', p.name + '. ' + p.text, j)); return; }
        if (s.t === 'row') { const n = PAGES[page].rows.indexOf(s.r), of = s.r.of; el(rowBox(n), i, of ? 'radiogroup' : 'switch', s.r.label + (of ? '' : '. ' + s.r.text)); if (tiles(s.r)) of.forEach((o, j) => el(reachTile(n, j), i, 'radio', o[1] + '. ' + o[2], j)); else if (of) { const b = rowBox(n), h = b.w >> 1; el({ x: b.x + h, y: b.y, w: h >> 1, h: b.h }, i, 'button', 'Before', 'b'); el({ x: b.x + h + (h >> 1), y: b.y, w: b.w - h - (h >> 1), h: b.h }, i, 'button', 'Next', 'n'); } return; }
        el(reachEnd(s), i, 'button', { reload: 'Reload now', back: 'Reset all', close: 'Close' }[s.t]);
      });
    }
    for (const e of hits.children) { const s = st[+e.dataset.i], j = e.dataset.j; if (s.t === 'tabs') e.setAttribute('aria-selected', +j === page);
      if (s.r) { if (!s.r.of) e.setAttribute('aria-checked', !!val(s.r) && !held(s.r)); else if (s.r.line) e.setAttribute('aria-valuetext', (s.r.of.find(o => o[0] === val(s.r)) || s.r.of[0])[1]); else if (j != null) e.setAttribute('aria-checked', s.r.of[j][0] === val(s.r)); e.setAttribute('aria-disabled', !!fixed(s.r)); } }
  }
  function show() {   // everything as it stands now, the focus on the thing chosen
    const n = stops().length; idx = Math.min(idx, n - 1); build(); draw();
    const e = [...hits.children].find(q => +q.dataset.i === idx && (q.getAttribute('role') !== 'tab' || +q.dataset.j === page)); if (e && document.activeElement !== e) e.focus();
  }
  // (what is done to a row can bring the Reload row or take it away: the box stays on the thing it was on, not on its number. Reset all took
  // that row away, the box slid on to Close, and the second press, meant as Undo, closed the menu)
  const keep = f => { const s = stops()[idx], did = f(), st = stops(), i = st.findIndex(q => q.t === s.t && q.r === s.r); idx = i < 0 ? Math.min(idx, st.length - 1) : i; return did; };
  const move = d => { hot = null; const n = stops().length; idx = (idx + d + n) % n; show(); };
  const turnTo = (i, first) => { page = (i + PAGES.length) % PAGES.length; hot = null; slide = null; idx = first ? 1 : 0; show(); };
  function change(r, v) {   // (a switch's knob slides over, a few pictures long)
    if (!keep(() => set(r, v))) return; if (!r.of) { slide = { r, t: performance.now() }; const run = () => { draw(); if (slide && dlg.open) requestAnimationFrame(run); }; requestAnimationFrame(run); } show(); }
  function step(d) {   // left and right: another page, another choice, a switch's knob to that side
    const s = stops()[idx]; hot = null;
    if (s.t === 'tabs') turnTo(page + d);
    else if (s.r && s.r.of) { const j = s.r.of.findIndex(o => o[0] === val(s.r)); change(s.r, s.r.of[Math.max(0, Math.min(s.r.of.length - 1, j + d))][0]); show(); }
    else if (s.r) change(s.r, d > 0);
    else if (s.t === 'back' && d > 0 || s.t === 'close' && d < 0) move(d);   // (these two stand side by side)
  }
  function act() {
    const s = stops()[idx];
    if (s.t === 'tabs') move(1);
    else if (s.r) { if (s.r.of) { const j = s.r.of.findIndex(o => o[0] === val(s.r)); change(s.r, s.r.of[(j + 1) % s.r.of.length][0]); } else change(s.r, held(s.r) && !s.r.why || !FX[s.r.k]); }
    else if (s.t === 'reload') { try { sessionStorage.setItem('stunts-restart-go', '1'); } catch (_) {} location.reload(); }   // (straight back into the game, not by way of the welcome screen: index.html)
    else if (s.t === 'back') { keep(back); show(); }
    else close();
  }
  let pAt = -1e4;   // (when P last went to the game to stop a race: it takes a picture or two to stop, and a second P just then set it going again)
  const tapKey = code => { pAt = performance.now(); const ev = { code, key: code.slice(3).toLowerCase(), repeat: false, preventDefault() {} }; key(ev, true); setTimeout(() => key(ev, false), 80); };
  function open() {
    if (dlg.open || document.querySelector('dialog[open]')) return;
    window.stuntsFxUnder = window.stuntsPaused || mem.slice(0xA0000, 0xA0000 + 64000);   // (the screen without the game's PAUSE box, which would stand over the very thing looked at: main.js leaves it out while the menu is up)
    if (window.qolLetGo) qolLetGo();   // (the gas held as it opened: let go of for the game, whose keys end here; else the car drove off by itself afterwards)
    if (racing() && !window.stuntsPaused && performance.now() - pAt > 500) tapKey('KeyP');   // (a race waits under the menu: paused, as when the page loses the focus, qol.js; any key goes on, a second P too)
    feels(); again = performance.now(); ran = -1; going = false; fitMenu(); dlg.showModal(); idx = 1; hot = over = null; down = -1; undo = null; show();
  }
  function close() { if (dlg.open) dlg.close(); window.stuntsFxUnder = null; hud.drawn = null; }
  addEventListener('resize', () => { if (dlg.open) { fitMenu(); built = ''; show(); } });
  const hitOf = e => e.target.closest && e.target.closest('.hit');
  // (the mouse chooses by moving, not by lying where the menu opened: the browser says 'over' for that too)
  let mx = -1, my = -1; addEventListener('pointermove', e => { if (!dlg.open) { mx = e.clientX; my = e.clientY; over = null; } }, true);
  hits.addEventListener('pointermove', e => {
    const h = hitOf(e); if (!h || e.pointerType === 'touch' || e.clientX === mx && e.clientY === my) return; mx = e.clientX; my = e.clientY; if (h !== over) { point(h); show(); }
  });
  function point(h) {
    const i = +h.dataset.i, s = stops()[i], j = h.dataset.j == null ? null : +h.dataset.j; over = h; idx = i;
    hot = s.t === 'tabs' ? { t: 'tab', i: j } : s.r && tiles(s.r) && j != null ? { t: 'opt', i: PAGES[page].rows.indexOf(s.r), j } : null;
  }
  UI.by.change(() => { if (!UI.by.mouse) hot = over = null; if (dlg.open) draw(); });   // (the keys: from where the mouse was; the mouse: the red box goes)
  hits.addEventListener('pointerleave', () => { hot = over = null; draw(); });
  hits.addEventListener('pointerdown', e => { const h = hitOf(e); if (h) { down = +h.dataset.i; if (UI.by.mouse) point(h); draw(); } });
  for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => { if (down >= 0) { down = -1; if (dlg.open) draw(); } }, true);
  hits.addEventListener('click', e => {
    const h = hitOf(e); if (!h) return; idx = +h.dataset.i; const s = stops()[idx], j = h.dataset.j;
    if (s.t === 'tabs') { turnTo(+j); if (UI.by.mouse) { hot = { t: 'tab', i: +j }; draw(); } return; }   // (the mouse is still on it)
    if (s.r && s.r.line) { if (j) step(j === 'b' ? -1 : 1); else show(); return; }
    if (s.r && s.r.of) { if (j != null) change(s.r, s.r.of[j][0]); show(); return; }
    act(); if (dlg.open) show();
  });
  // (a click beside it, on the race, closes it; not a press that began inside and ended out there)
  let downOut = false; dlg.addEventListener('pointerdown', e => { downOut = e.target === dlg; });
  dlg.addEventListener('click', e => { const out = downOut; downOut = false; if (e.target === dlg && out) close(); });   // (forgotten each time: a finger's tap that opens the menu ends in a click on it, and that closed it again after one like that)
  dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });
  // keys: E opens it; while it's up, its keys, and none reach the game (nor their releases)
  const swallow = new Set(), may = (og = false) => !document.getElementById('loading') && OG_MODE === og && !typing() && !document.getElementById('setup') && !document.querySelector('dialog[open], #rsask.on');
  function onKey(e, down) {
    if (!down && swallow.has(e.code)) { swallow.delete(e.code); e.stopImmediatePropagation(); e.preventDefault(); return; }
    if (dlg.open) {
      e.stopImmediatePropagation(); e.preventDefault();
      if (!down || e.repeat && !swallow.has(e.code)) return;   // (nor a key held since before it opened: the gas is not a step up)
      swallow.add(e.code);
      const c = e.code;
      if (c === 'ArrowUp' || (c === 'Tab' && e.shiftKey)) move(-1);
      else if (c === 'ArrowDown' || c === 'Tab') move(1);
      else if (e.repeat) return;
      else if (c === 'ArrowLeft') step(-1);
      else if (c === 'ArrowRight') step(1);
      else if (c === 'PageUp' || c === 'PageDown') turnTo(page + (c === 'PageUp' ? -1 : 1), true);
      else if (c === 'Enter' || c === 'NumpadEnter' || c === 'Space') act();
      else if (c === 'Escape' || c === 'KeyE') close();
      return;
    }
    // (held on past the closing: its repeats end here too, and so does its release; pressed anew, it is the game's again)
    if (down && swallow.has(e.code)) { if (e.repeat) { e.stopImmediatePropagation(); e.preventDefault(); return; } swallow.delete(e.code); }
    if (down && e.code === 'KeyE' && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey && may()) {   // (E: no key of the game's)
      swallow.add(e.code); e.stopImmediatePropagation(); e.preventDefault(); open();
    } else if (down && e.code === 'KeyE' && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey && may(true)) {   // (in the 1990 look, which is remembered from one start to the next: E did nothing there, and the menu seemed gone)
      swallow.add(e.code); e.stopImmediatePropagation(); e.preventDefault(); if (window.qolSay) qolSay('Effects are for HD mode. Press H to turn it on');
    } else if (down && !e.repeat) pAt = e.code === 'KeyP' && !window.stuntsPaused ? performance.now() : -1e4;
  }
  addEventListener('keydown', e => onKey(e, true), true);
  addEventListener('keyup', e => onKey(e, false), true);
  // the button, on the Options screen (window.stuntsOptions, main.js) below the Wheel's (lgffb.js); and a gamepad in the menu
  // (qol.js leaves the game its keys alone while it's up): d-pad or stick, A to switch, B to close, the shoulder buttons for the pages
  // (and opened with the right stick pressed in, button 11 of the standard mapping: the one the game has no use for (qol.js) that
  // no thumb presses while steering, as it might the left one. Of a pad only: a wheel that shows as one numbers its buttons its own way)
  let pad = {}, again = 0, ran = -1, going = false, stick = true, rep = 0;
  const loop = t => {
    requestAnimationFrame(loop);
    opener.place(!!window.stuntsOptions && !document.getElementById('setup') && !OG_MODE);
    const gp = navigator.getGamepads && !(window.stuntsWheel && stuntsWheel.active) ? [...navigator.getGamepads()].find(g => g && g.connected) : null, std = !!gp && gp.mapping === 'standard';
    if (dlg.open) {
      if (keep(feels)) show();   // (the pad first used in here)
      // (a stick and keys that repeat only of a standard pad: a wheel's pedal can lie on the same axis, down for good at rest)
      const b = i => !!(gp && gp.buttons[i] && gp.buttons[i].pressed), x = std && gp.axes[0] || 0, y = std && gp.axes[1] || 0;
      const now = { u: b(12) || y < -0.6, d: b(13) || y > 0.6, l: b(14) || x < -0.6, r: b(15) || x > 0.6, a: b(0), x: b(1) || b(9) || b(11), p: b(UI.dev.PAD.menu.PageUp), n: b(UI.dev.PAD.menu.PageDown) }, was = pad; pad = now;
      // (up and down: again and again after a moment while held, as a key repeats)
      const go = now.u !== now.d, first = go && !(now.u ? was.u : was.d); if (first) rep = t + 400;
      if (first || go && std && rep && t >= rep) { if (!first) rep = t + 110; move(now.u ? -1 : 1); } if (!go) rep = 0; if (now.l && !was.l) step(-1); if (now.r && !was.r) step(1);
      if (now.p && !was.p) turnTo(page - 1, true); if (now.n && !was.n) turnTo(page + 1, true);
      // (closed as the button is let go, not as it goes down: held on, it was an Esc or Enter for the game, qol.js)
      if (now.a && !was.a) { if (stops()[idx].t === 'close') going = true; else act(); } if (now.x && !was.x) going = true;
      if (going && !now.a && !now.x) close();
      if (dlg.open && window.stuntsPaused) window.stuntsFxUnder = stuntsPaused;   // (as it was the moment it stopped)
      if (dlg.open && t - again > 700) {   // (what is off by itself, the screen's rate: as they come. And a race whose clock still runs, the pause missed by a picture late just then: paused now)
        again = t; draw(); const a = D + S.state + 320, k = view.raceView && !window.stuntsPaused && mem[D + S.game_replay_mode] === 0 ? mem[a] | mem[a + 1] << 8 : -1; if (k > 0 && ran >= 0 && k !== ran) { tapKey('KeyP'); ran = -1; } else ran = k;
      }
      stick = true;
    } else {
      pad = { u: true, d: true, l: true, r: true, a: true, x: true, p: true, n: true }; rep = 0;   // (the press that opened something isn't taken for one in here)
      const was = stick, b = gp && gp.buttons[UI.dev.PAD.menu.KeyE]; stick = !!(b && b.pressed); if (stick && !was && std && may()) open();
    }
  };
  requestAnimationFrame(loop);
})();
