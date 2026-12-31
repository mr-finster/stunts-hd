// Random track: a button on the track menu, under Import / Export, and the box it opens, in the look of the Effects menu, drawn with the page's kit (ui.js).
// You choose a style, a size and how hard, and on the second page how much of what; each change makes a track at once (trkgen.js), as a map with a
// car running round it in here and, behind the box, as the game's own 3D overview, with its sky and its name (StuntsTracks.show: the worker's part). Another makes the next;
// the ones before are kept to go back to. Use it: it goes on your list, under its seed's name, and stays on the menu. Race it: that, and off. Closed otherwise, the track that was there is back.
// A seed and the choices always make the same track: the code (R1-000-WILDFOX) holds both, and is taken in the seed's own box.
// Worked with the mouse, a finger, the keys (arrows, Tab, Enter, Esc, Page Up and Down) or a gamepad; R or the pad's X opens it.
'use strict';
(function () {
  const G = window.StuntsTrackGen, K = window.StuntsTracks, UI = typeof StuntsUI === 'undefined' ? null : StuntsUI; if (!G || !K || !UI) return;
  const { COL, long, lines } = UI, WH = COL.white, YEL = COL.yellow;
  // ---- what there is to choose: [value, name, what it says of it]; the first of the extras is the style's own
  const STYLES = [['classic', 'Classic', 'A bit of everything, like the tracks of 1990.'], ['stunts', 'Stunts', 'Jumps, loops and corkscrews, one after the other.'], ['speed', 'Speed', 'Long straights and wide, banked corners. Flat out.'],
    ['rally', 'Rally', 'Dirt roads over the hills, tight and twisty.'], ['winter', 'Winter', 'Ice and snow country. Brake early.'], ['city', 'City', 'Boulevards, tunnels and bridges among the offices.'], ['any', 'Any', 'A surprise: another style with every track.']];
  const SOME = w => [['auto', 'Auto', 'As many ' + w + ' as the style likes.'], ['none', 'None', 'No ' + w + ' at all.'], ['some', 'Some', 'At least one of them, where there is room.'], ['lots', 'Lots', 'As many ' + w + ' as fit.']];
  const ROWS = [
    [{ k: 'vibe', label: 'Style', of: STYLES, tiles: true },
      { k: 'size', label: 'Size', of: [['short', 'Short', 'A quick one, about a minute and a half.'], ['medium', 'Medium', 'A bit over two minutes a lap.'], ['long', 'Long', 'Nearly four minutes a lap.'], ['huge', 'Huge', 'All over the map, five minutes or more. Pack a lunch.']] },
      { k: 'level', label: 'Difficulty', of: [['easy', 'Easy', 'Wide corners and a gentle road.'], ['medium', 'Medium', 'Some tight corners, some surprises.'], ['hard', 'Hard', 'Tight corners and wild roads.']] },
      { k: 'seed', label: 'Seed' }],
    [{ k: 'jumps', label: 'Jumps', of: SOME('jumps') }, { k: 'loops', label: 'Loops', of: SOME('loops and corkscrews') }, { k: 'pipes', label: 'Tunnels, pipes', of: SOME('tunnels and pipes') }, { k: 'hills', label: 'Hills', of: SOME('hills') }, { k: 'lakes', label: 'Lakes', of: SOME('lakes') },
      { k: 'place', label: 'Place', of: [['auto', 'Auto', 'Where the style is at home.'], ['desert', 'Desert', 'Red rocks and cactuses.'], ['tropics', 'Tropics', 'Palms and green hills.'], ['alpine', 'Alpine', 'Snowy peaks and pines.'], ['city', 'City', 'A skyline and offices.'], ['country', 'Country', 'Barns, windmills and trees.']] }]];
  const PAGES = ['Track', 'Extras'], DEF = { vibe: 'classic', size: 'medium', level: 'medium', jumps: 'auto', loops: 'auto', pipes: 'auto', hills: 'auto', lakes: 'auto', place: 'auto' }, KEYS = Object.keys(DEF), row = k => ROWS.flat().find(r => r.k === k), has = (k, v) => row(k).of.some(q => q[0] === v);
  const store = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };
  const opt = Object.assign({}, DEF); try { const o = JSON.parse(localStorage.getItem('stunts-rnd')) || {}; for (const k of KEYS) if (has(k, o[k])) opt[k] = o[k]; } catch (_) {}

  // ---- seeds: two short words, so the track has a name (eight letters are all a track's file has)
  const ONE = 'WILD MAD HOT FAST BIG OLD RED COOL BOLD LOUD EPIC ODD TINY ICY SLY FLAT HIGH LOW LAZY EASY MEAN KEEN GOLD BLUE DARK SUN MOON STAR RUSH ZOOM TURBO NITRO MEGA SUPER LUCKY CRAZY DIZZY RUSTY DUSTY FUNKY'.split(' ');
  const TWO = 'FOX GOAT LOOP BEND RUN HILL MOOSE BEAR WOLF CAT DOG OWL CROW TOAD FROG CRAB HARE LYNX PUMA BULL RAM BEE ANT DUCK SWAN HAWK LAP LANE ROAD PASS PEAK CAPE BAY ROCK MILE DASH SPIN DRIFT TWIST FLIP'.split(' ');
  const pick = l => l[Math.floor(Math.random() * l.length)];
  function newSeed() { for (;;) { const s = pick(ONE) + pick(TWO); if (s.length <= 8) return s.length < 8 && Math.random() < .5 ? s + Math.floor(Math.random() * 9 + 1) : s; } }
  const bare = s => s.normalize('NFD').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
  // (the code: R1, a digit for each choice, the extras' only as far as one differs, the seed)
  const code = t => { const d = KEYS.map(k => row(k).of.findIndex(q => q[0] === t.o[k])).join(''); return 'R1-' + d.slice(0, 3) + d.slice(3).replace(/0+$/, '') + '-' + t.seed; };
  function uncode(s) {
    // (with words round it too, as it was sent)
    const m = /\bR1-([0-9]{3,9})-([A-Z0-9]{1,10})/.exec(s.toUpperCase()); if (!m) return null; const o = Object.assign({}, DEF);
    for (let i = 0; i < m[1].length; i++) { const q = row(KEYS[i]).of[+m[1][i]]; if (!q) return null; o[KEYS[i]] = q[0]; } return { o, seed: m[2] };
  }

  // (what Send sends: the website opens this very track from it, and the box finds the code in it, pasted in the app)
  const LINK = 'https://stunts-recomp.pages.dev/stunts/';

  // ---- the tracks made, the one up now, and the one that was on the menu before
  let past = [], at = -1, was = null, wait = 0, raced = false;   // (raced: one of these has been raced since the page began: the main menu then has the button too, for the next)
  let sent = (/[?&]track=([A-Za-z0-9-]+)/.exec(location.search) || [])[1] || '';   // (a friend's link)
  const cur = () => past[at];
  const same = (a, b) => KEYS.every(k => a[k] === b[k]);
  function make(seed, o = opt) {
    const q = Object.assign({}, o); if (q.vibe === 'any') { let h = 7; for (const c of seed) h = (h * 31 + c.charCodeAt(0)) % 9973; q.vibe = STYLES[h % 6][0]; }
    const g = G(Object.assign({ seed }, q)); if (!g) return null;
    // (a copy of the game without that sky, Stunts 1.0 has no Alpine: under another; the game would stop at it)
    for (let i = 4; i >= 0 && K.noScenery(g.data); i--) g.data[900] = i;
    const d = g.data.slice(); d.fill(0, 0, 900); return { seed, o: q, asked: Object.assign({}, o), g, map: K.chart(g.data), land: K.chart(d) };
  }
  function add(t) { if (!t) return tell(false, 'No track came of that. Try another seed.'); if (past.length > 29) past.shift(); past.push(t); at = past.length - 1; up(); }   // (always at the end: none is lost by going back)
  function up() { t0 = performance.now(); fresh = t0; look(); const e = $('rndseed'); if (document.activeElement !== e || UI.dev.kind === 'pad') e.value = cur().seed; clearTimeout(wait); wait = setTimeout(shown, 90); draw(); }
  function look() { const r = cur().g.route, X = r.map(q => q[0]), Y = r.map(q => q[1]); view.asideAt = { x0: Math.min(...X) * 1024, x1: (Math.max(...X) + 1) * 1024, z0: -(Math.max(...Y) + 1) * 1024, z1: -Math.min(...Y) * 1024 }; }   // (where the road is: the 3D view goes there)
  // (on the track menu behind: the last one chosen, when the game has taken the one before)
  let busy = false, again = false;
  async function shown() {
    if (busy) { again = true; return; } busy = true;
    try { do { again = false; const t = cur(); if (t && dlg.open) await K.show(t.seed.slice(0, 8), t.g.data); } while (again); } finally { busy = false; }
  }
  // the track of the day: the same for everyone, its style, size and difficulty by the date where you are (its seed: 1JAN27)
  function today(d = new Date()) { const seed = d.getDate() + 'JANFEBMARAPRMAYJUNJULAUGSEPOCTNOVDEC'.substr(d.getMonth() * 3, 3) + d.getFullYear() % 100, o = Object.assign({}, DEF); let n = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5; o.vibe = STYLES[n % 6][0]; o.size = ['medium', 'long', 'short', 'medium', 'long'][n % 5]; o.level = ['medium', 'easy', 'medium', 'hard'][n % 4]; return { seed, o }; }
  const isToday = t => { const d = today(); return t.seed === d.seed && same(t.o, d.o); };
  const change = (k, v, more) => { if (opt[k] === v) return; opt[k] = v; { let o = {}; try { o = JSON.parse(localStorage.getItem('stunts-rnd')) || {}; } catch (_) {} o[k] = v; store('stunts-rnd', JSON.stringify(o)); } if (more) return; told = null; add(make(cur().seed)); };
  const mine = () => { try { const o = JSON.parse(localStorage.getItem('stunts-rnd')) || {}; for (const k of KEYS) opt[k] = has(k, o[k]) ? o[k] : DEF[k]; } catch (_) {} };   // (the choices last made here)
  const another = () => { told = null; if (cur() && isToday(cur())) mine(); add(make(newSeed())); };   // (after the track of the day: your own choices again)

  // ---- the page's part: a dialog, the canvas in it, and over it a button for each thing
  const css = document.createElement('style');
  css.textContent = `
    #trkrnd { border: 0; padding: 0; background: transparent; overflow: hidden auto; scrollbar-width: none; cursor: auto; outline: 0; max-width: 100vw; max-height: calc(100dvh - 4px);
      margin: auto max(calc(var(--u) * 6), env(safe-area-inset-right)) auto auto; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; }
    #trkrnd.tall { margin: auto auto max(6px, env(safe-area-inset-bottom)); }
    #trkrnd::backdrop { background: transparent; }
    #trkrnd .in { position: relative; }
    #trkrnd [hidden] { display: none; }
    #trkrnd button { position: absolute; padding: 0; border: 0; background: none; outline: 0; cursor: pointer; touch-action: manipulation; }
    #trkrnd input { position: absolute; box-sizing: border-box; margin: 0; border: 0; border-radius: 0; outline: 0; background: transparent; padding: calc(var(--u) * 2) calc(var(--u) * 5) 0; font: calc(var(--u) * 8)/calc(var(--u) * 10) stunts-slim, ui-monospace, Menlo, monospace;
      letter-spacing: 0; color: ${YEL}; caret-color: ${YEL}; text-transform: uppercase; touch-action: manipulation; user-select: text; -webkit-user-select: text; -webkit-text-size-adjust: none; text-size-adjust: none; }
    #trkrnd ::selection { background: ${COL.blue}; color: ${WH}; }
    #rndmsg { position: absolute; left: 0; top: 0; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); margin: 0; }`;
  document.head.appendChild(css);
  if (!UI.ICON.dice) UI.ICON.dice = ['.###########.', '#...........#', '#.##.....##.#', '#.##.....##.#', '#...........#', '#....###....#', '#....###....#', '#....###....#', '#...........#', '#.##.....##.#', '#.##.....##.#', '#...........#', '.###########.'];
  const opener = UI.opener('rndbtn', 'Random track', 'dice', 'Make up a new track (R)', 'KeyR');
  const dlg = document.createElement('dialog'); dlg.id = 'trkrnd'; dlg.setAttribute('aria-label', 'Random track');
  const inn = document.createElement('div'), art = UI.sheet(), c = art.c; inn.className = 'in'; inn.appendChild(art.cv);
  const els = {}, $ = id => els[id], mk = (id, tag, label) => { const e = document.createElement(tag); if (tag === 'button') e.type = 'button'; e.id = id; e.setAttribute('aria-label', label); els[id] = e; inn.appendChild(e); return e; };
  PAGES.forEach((n, i) => mk('rndtab' + i, 'button', n)); ROWS.flat().forEach(r => { if (r.of) mk('rnd_' + r.k, 'button', r.label); else mk('rndseed', 'input', 'The seed: type your name, or paste a code'); }); mk('rndback', 'button', 'All to Auto');
  for (const [id, l] of [['rndday', 'Track of the day'], ['rndcode', 'Send'], ['rndprev', 'The track before'], ['rndnext', 'The track after'], ['rndnew', 'Another'], ['rnduse', 'Keep it'], ['rndrace', 'Race it'], ['rndx', 'Close']]) mk(id, 'button', l);
  { const e = $('rndseed'); e.type = 'text'; e.maxLength = 200; e.spellcheck = false; for (const [k, v] of [['autocomplete', 'off'], ['autocapitalize', 'characters'], ['autocorrect', 'off'], ['enterkeyhint', 'done']]) e.setAttribute(k, v); }
  const msg = document.createElement('p'); msg.id = 'rndmsg'; msg.setAttribute('role', 'status'); inn.appendChild(msg); dlg.appendChild(inn); document.body.appendChild(dlg);
  for (const ev of ['pointerdown', 'pointerup', 'pointermove', 'click']) dlg.addEventListener(ev, e => e.stopPropagation());   // (not the game's mouse)
  const coarse = matchMedia('(pointer: coarse)');

  // ---- where things stand, in dots; u: a dot's size on the page. t: a finger's width in dots; side: a phone on its side, the map beside the choices
  const MAP = 90; let u = 2, L = null, page = 0, hot = null, down = null, told = null, t0 = 0, mouseAt = 0;
  function layout(t, side) {
    const w = 250, X = side ? 5 : 7, W = side ? X * 2 + w + 6 + MAP + 8 : 264, l = { side, w: W, b: {} }, b = l.b, rh = Math.max(16, t); let y = side ? 5 : 6;
    if (!side) { l.title = { x: X, y, w, h: 13 }; y += 17; }
    const th = Math.max(side ? 18 : 18, t); PAGES.forEach((_, i) => { b['rndtab' + i] = { x: X + i * 126, y, w: 124, h: th }; }); y += th + 4;
    // (the choices: the style's pictures, then lines; on the second page lines alone, the same height in all)
    const ph = side ? 50 : 63, H = ph + 3 * rh; l.body = { x: X, y, w, h: H }; b.rnd_vibe = { x: X, y, w, h: ph }; b.rnd_size = { x: X, y: y + ph, w, h: rh }; b.rnd_level = { x: X, y: y + ph + rh, w, h: rh };
    const sy = y + ph + 2 * rh; l.seed = { x: X, y: sy, w, h: rh }; b.rndcode = { x: X + w - 48, y: sy + 1, w: 46, h: rh - 2 }; b.rndday = { x: X + w - 48 - 48, y: sy + 1, w: 46, h: rh - 2 }; b.rndseed = { x: X + 40, y: sy + 1, w: w - 40 - 98, h: rh - 2 };
    ROWS[1].forEach((r, i) => { const a = Math.round(H * i / 7), z = Math.round(H * (i + 1) / 7); b['rnd_' + r.k] = { x: X, y: y + a, w, h: z - a }; }); { const a = Math.round(H * 6 / 7); b.rndback = { x: X + w - 72, y: y + a + 1, w: 70, h: H - a - 2 }; l.back = y + a; } y += H + 4;
    const m = MAP + 2, bh = Math.max(16, t);
    if (side) {
      const mx = X + w + 6; l.map = { x: mx, y: 5, w: m, h: m }; l.say = { x: mx, y: 5 + m + 3, w: m }; l.lcd = { x: X, y, w, h: 15 }; l.n = 1; y += 19;
      const g = [['rndprev', 24], ['rndnext', 24], ['rndnew', 50], ['rnduse', 46], ['rndrace', 50], ['rndx', 46]]; let x = X; for (const [id, q] of g) { b[id] = { x, y, w: q, h: bh }; x += q + 2; } y += bh + 5; l.h = Math.max(y, 5 + m + 3 + 40);
    } else {
      l.map = { x: X, y, w: m, h: m }; const sx = X + m + 6, sw = X + w - sx, aw = Math.max(24, t); l.say = { x: sx, y: y + 1, w: sw }; b.rndprev = { x: sx, y: y + m - bh, w: aw, h: bh }; b.rndnext = { x: X + w - aw, y: y + m - bh, w: aw, h: bh }; y += m + 4;
      l.lcd = { x: X, y, w, h: 25 }; l.n = 2; y += 29; let x = X; for (const [id, q] of [['rndnew', 68], ['rnduse', 60], ['rndrace', 62], ['rndx', 54]]) { b[id] = { x, y, w: q, h: Math.max(18, t) }; x += q + 2; } y += Math.max(18, t) + 7; l.h = y;
    }
    return l;
  }
  function fitBox() {
    const ww = innerWidth, wh = innerHeight, dpr = devicePixelRatio || 1, tall = ww < wh * .8, touch = coarse.matches; let best = null;
    const fits = (px, sides) => v => sides.map(s => layout(Math.ceil(px / v), s)).find(l => l.w * v <= (tall ? ww - 12 : touch ? ww - 24 : l.side ? ww * .72 : Math.max(ww * .415, Math.min(ww - 16, 416))) && l.h * v <= wh - (l.side ? 8 : 14));
    for (const px of touch ? [40, 34, 28] : [0]) best = best || UI.dots(fits(px, [false]), touch ? 1.4 : dpr > 1.5 ? 1.6 : 1.5) || UI.dots(fits(px, [false, true]));
    if (!best) { const v = Math.max(1, Math.min(1.5, (ww - 12) / 264)); best = [v, layout(touch ? Math.ceil(34 / v) : 0, ww > 370 * v)]; }   // (no room for all of it: it scrolls)
    [u, L] = best; art.size(L.w, L.h, u); dlg.style.setProperty('--u', u + 'px'); dlg.classList.toggle('tall', tall);
    if (dlg.open) beside(true);
    for (const id in L.b) { const b = L.b[id], e = $(id).style; e.left = b.x * u + 'px'; e.top = b.y * u + 'px'; e.width = b.w * u + 'px'; e.height = b.h * u + 'px'; }
  }
  // (the 3D track out from behind the box: hires-view.js, renderPreview; not where the box lies under it, an upright phone)
  function beside(on) { const g = document.getElementById('gl').getBoundingClientRect(), r = dlg.getBoundingClientRect(); view.asideTo = on && g.width && !dlg.classList.contains('tall') ? Math.max(0, Math.min(.6, (g.right - Math.max(g.left, r.left)) / g.width)) : 0; }
  const tiles = () => { const b = L.b.rnd_vibe, n = STYLES.length, w = (b.w - 4) / n; return STYLES.map((_, i) => { const x = Math.round(b.x + 2 + i * w); return { x, y: b.y + 11, w: Math.round(b.x + 2 + (i + 1) * w) - x - 1, h: b.h - 13 }; }); };

  // ---- drawn. The styles' pictures: a bit of road under each one's sky, and what it is known for
  const { box, round } = art;
  const PIC = { classic: ['#3f8ee8', '#a8d4ff', '#75bf62', '#2f7c2a'], stunts: ['#3c50c8', '#f0a878', '#8c5c50', '#3c8a34'], speed: ['#5868d8', '#ffd890', '#c08850', '#a88848'], rally: ['#4a90d8', '#d8ecff', '#6c9c48', '#4c7c2c'], winter: ['#6c8cc0', '#dce8f8', '#f4f8ff', '#3c7c44'], city: ['#2c3c78', '#d08088', '#3c4468', '#4c5058'], any: ['#202040', '#5050a0', '#303060', '#282850'] };
  const mixc = (a, b, f) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - f) + parseInt(b.slice(i, i + 2), 16) * f).toString(16).padStart(2, '0')).join('');
  function picture(k, X, Y, w, h) {
    const [top, low, hill, land] = PIC[k], hz = Math.round(h * .55), dot = (x, y, col, a = 1, b = 1) => { const x1 = Math.max(0, x), y1 = Math.max(0, y), x2 = Math.min(w, x + a), y2 = Math.min(h, y + b); if (x2 > x1 && y2 > y1) box(X + x1, Y + y1, x2 - x1, y2 - y1, col); };
    for (let y = 0; y < hz; y++) for (let x = 0; x < w; x++) dot(x, y, mixc(top, low, Math.min(4, Math.floor(y / hz * 4 + [.125, .625, .875, .375][(x & 1) + 2 * (y & 1)])) / 4));
    if (k === 'any') { dot(0, 0, '#34347c', w, h); for (let i = 0; i < 9; i++) dot((i * 11 + 3) % w, (i * 7 + 2) % h, '#7878d0'); ['.#####.', '##...##', '##...##', '....##.', '...##..', '...##..', '.......', '...##..', '...##..'].forEach((r, j) => { [...r].forEach((q, i) => { if (q === '#') { dot((w >> 1) - 3 + i + 1, (h >> 1) - 4 + j + 1, '#000'); } }); }); ['.#####.', '##...##', '##...##', '....##.', '...##..', '...##..', '.......', '...##..', '...##..'].forEach((r, j) => { [...r].forEach((q, i) => { if (q === '#') dot((w >> 1) - 3 + i, (h >> 1) - 4 + j, YEL); }); }); return; }
    for (let x = 0; x < w; x++) { const f = x / w, t = k === 'winter' ? Math.round(h * .32 * Math.max(Math.abs(((f * 2.1 + .2) % 1) - .5) * 2, .25)) : k === 'city' ? [4, 4, 7, 7, 7, 3, 9, 9, 9, 5, 5, 8, 8, 6, 6][Math.floor(f * 15)] : Math.round(h * .14 * (Math.sin(f * 7 + 1) * .5 + .8)); dot(x, hz - t, hill, 1, t); if (k === 'winter') dot(x, hz - t + 4, '#7c94b8', 1, Math.max(0, t - 4)); }
    if (k === 'city') for (let y = hz - 8; y < hz; y += 2) for (let x = 1; x < w; x += 2) if ((x * 7 + y * 5) % 3 === 0 && [4, 4, 7, 7, 7, 3, 9, 9, 9, 5, 5, 8, 8, 6, 6][Math.floor(x / w * 15)] > hz - y) dot(x, y, '#ffe88c');
    dot(0, hz, land, w, h - hz); const road = { rally: '#b07840', winter: '#a8e4f8' }[k] || '#50505c';
    for (let y = hz; y < h; y++) { const f = (y - hz + .5) / (h - hz), bend = k === 'speed' ? (1 - f) * (1 - f) * w * .34 : k === 'rally' ? Math.sin(f * 5) * w * .12 : k === 'classic' ? (1 - f) * (1 - f) * w * -.16 : 0, r = Math.max(1, Math.round(f * w * (k === 'city' ? .42 : .3))), m = Math.round(w / 2 + bend);
      if (k === 'speed') dot(m - r - 1, y, (y >> 1) & 1 ? '#e03030' : WH, 2 * r + 2, 1); dot(m - r, y, road, 2 * r, 1); if (k !== 'rally' && k !== 'winter' && ((y - hz) >> 1) & 1) dot(m, y, YEL); }
    if (k === 'stunts') {   // (a car in the air between two ramps)
      const g = h - 5, up = Math.round(h * .3), a = Math.round(w * .36); dot(0, hz, land, w, h - hz); dot(0, g, '#50505c', w, 5); for (let x = 1; x < w; x += 6) dot(x, g + 2, YEL, 3, 1);
      for (const m of [0, 1]) for (let x = 0; x < a; x++) { const t = Math.round(up * (x + 1) / a), X0 = m ? w - 1 - x : x; dot(X0, g - t, '#c89878', 1, t); dot(X0, g - t, '#38383f', 1, 2); if (x === a - 2 || x === a - 6) dot(X0, g - t + 2, '#8c5c44', 1, t - 2); }
      const cx = (w >> 1) - 4, cy = g - up - Math.round(h * .24); dot(cx + 2, cy, '#ff5050', 5, 2); dot(cx + 3, cy, '#a8e0ff', 3, 1); dot(cx, cy + 2, '#e02020', 9, 2); dot(cx + 1, cy + 4, '#101010', 2, 2); dot(cx + 6, cy + 4, '#101010', 2, 2);
      for (const [x, y] of [[-3, 3], [-6, 5], [-9, 8]]) dot(cx + x, cy + y, WH, 2, 1);
    }
    if (k === 'classic') { const x = Math.round(w * .72); dot(x, hz - 6, '#1c6a1c', 3, 6); dot(x - 1, hz - 4, '#1c6a1c', 5, 3); dot(x + 1, hz, '#5a3818', 1, 1); }
    if (k === 'winter') for (const x of [.1, .24, .8, .93]) { const X0 = Math.round(w * x); dot(X0 - 2, hz + 5, '#14501c', 5, 2); dot(X0 - 1, hz + 3, '#14501c', 3, 2); dot(X0, hz + 1, WH, 1, 2); }
    if (k === 'rally') for (const [x, y] of [[4, 2], [6, 4], [8, 1], [3, 5]]) dot(Math.round(w * .62) + x, h - 9 + y, '#d8b080', 2, 1);
  }
  const say = (o, k) => row(k).of.find(q => q[0] === o[k]) || row(k).of[0], many = (n, one, more = one + 's') => n + ' ' + (n === 1 ? one : more);
  // (about how long a lap takes: seconds a square of road, measured with the game's own opponents on 76 of them)
  const lap = t => { const s = Math.round(t.g.length * { classic: 1.74, stunts: 1.6, speed: 1.4, rally: 1.75, winter: 1.95, city: 1.62 }[t.o.vibe] / 5) * 5; return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const facts = t => { const w = t.g.words; return [[w.jumps, 'jump'], [w.loops, 'loop'], [w.corkscrews, 'corkscrew'], [w.pipes, 'pipe'], [w.tunnels, 'tunnel'], [w.banks, 'banked bend'], [w.bridges, 'bridge'], [w.crossings, 'crossing']].filter(q => q[0]).map(q => many(...q)); };
  function tell(ok, t) { told = { ok, t }; msg.textContent = ''; msg.textContent = t; draw(); }
  const HELP = { rndtab0: 'What kind of track it is.', rndtab1: 'More or less of what you like.', rndseed: 'Type your name and it makes your own track. Or paste the code a friend sent you.', rndday: 'The track of the day, the same one for everybody. A new one every midnight.', rndcode: () => coarse.matches && navigator.share ? 'Sends this track to a friend, as a link.' : 'Copies a link to this very track. Paste it to a friend.', rndprev: 'Back to the track before this one.', rndnext: 'On to the track after this one.',
    rndnew: 'Makes another track with the same choices.', rnduse: 'Saves it on your list of tracks, and back to the menu.', rndrace: 'Saves it on your list and starts the race.', rndx: 'Back to the menu and the track that was there. These are kept till you leave the page.', rndback: 'Every extra as the style likes it.' };
  const focus = () => document.activeElement && document.activeElement.id;
  function draw() {
    if (!dlg.open || !L || !UI.ready() || !cur()) return;
    const p = art, def = UI.wide(), sl = UI.slim(), b = L.b, t = cur(), me = focus(), m = UI.by.mouse, pad = UI.dev.kind === 'pad';
    $('rndback').hidden = !page || !set(); c.clearRect(0, 0, L.w, L.h); p.panel(0, 0, L.w, L.h); if (L.title) p.title(L.title, 'Random track');
    PAGES.forEach((n, i) => { const q = b['rndtab' + i], on = page === i; p.button(q.x, q.y, q.w, q.h, on, on); p.text(i && set() ? n + ': ' + set() + ' set' : n, q.x + q.w / 2, q.y + ((q.h - 8) >> 1) + (on ? 1 : 0), i && set() && !on ? YEL : WH, sl, on ? COL.greenDark : '#000', 'center'); const s = pad && UI.dev.sign(i ? 'PageDown' : 'PageUp'); if (s) UI.dev.draw(p, s, i ? q.x + q.w - s.w - 5 : q.x + 5, q.y + ((q.h - 11) >> 1) + (on ? 1 : 0)); });
    p.sunk({ x: L.body.x - 1, y: L.body.y - 1, w: L.body.w + 2, h: L.body.h + 2 }, COL.plate);
    ROWS[page].forEach((r, i) => {
      const id = r.of ? 'rnd_' + r.k : 'rndseed', q = r.of ? b[id] : L.seed, y = r.tiles ? q.y + 2 : q.y + ((q.h - 8) >> 1); if (i) p.rule(q.x + 1, q.y - 1, q.w - 2); if (r.of && !m && me === id) box(q.x, q.y, q.w, q.h, COL.focus);
      p.text(r.label, q.x + 4, y, WH, def, '#000');
      if (r.tiles) {
        const o = say(opt, r.k); p.text(o[1] + (o[0] === 'any' ? ': ' + say(t.o, 'vibe')[1] : ''), q.x + q.w - 5, y, YEL, def, '#000', 'right');
        tiles().forEach((z, j) => { const on = r.of[j][0] === opt.vibe, h = z.h - 11; round(z.x, z.y, z.w, z.h, on ? WH : '#000', 1); box(z.x + 1, z.y + 1, z.w - 2, z.h - 2, on ? COL.green : '#444'); picture(r.of[j][0], z.x + 1, z.y + 1, z.w - 2, h); p.text(r.of[j][1], z.x + z.w / 2, z.y + h + 2, on ? WH : '#d4d4d4', sl, on ? COL.greenDark : 0, 'center'); if (m && hot === 'tile' + j) p.hover(z, 1); });
      } else if (r.of) {
        const o = say(opt, r.k), n = r.of.indexOf(o), x1 = q.x + q.w - 13, x0 = x1 - 104; p.text(o[1], (x0 + 8 + x1) >> 1, y, r.k !== 'size' && r.k !== 'level' && !n ? '#c8c8c8' : YEL, def, '#000', 'center'); const lit = m && hot && hot.startsWith(id) ? hot.slice(-1) : '';
        p.arrow(x0, y, -1, n > 0 ? lit === '<' ? YEL : COL.greenLight : '#525252'); p.arrow(x1, y, 1, n < r.of.length - 1 ? lit === '>' ? YEL : COL.greenLight : '#525252');
      } else { p.display(b.rndseed); p.press(b.rndday, 'Today', { down: down === 'rndday' }); p.press(b.rndcode, 'Send', { down: down === 'rndcode' }); }
      if (r.of && !m && me === id) p.mark(q);
    });
    if (page) { p.rule(L.body.x + 1, L.back - 1, L.body.w - 2); p.text(set() ? set() + ' of 6 set' : 'All as the style likes', L.body.x + 4, L.back + ((L.body.y + L.body.h - L.back - 8) >> 1), '#d8d8d8', sl, '#000'); if (set()) p.press(b.rndback, 'All to Auto', { down: down === 'rndback' }); }
    p.display(L.map); chartUp();
    // (beside the map: its name, how long, what is in it)
    const s = L.say, f = facts(t), name = t.seed.slice(0, 8), land = t.map.land; p.text(name, s.x, s.y, YEL, def, '#000');
    if (L.side) { const n = Math.floor((L.h - s.y - 16) / 10), l = [land, 'About ' + lap(t), ...f, ...(past.length > 1 ? [(at + 1) + ' of ' + past.length] : [])]; (l.length <= n ? l : lines([land, 'About ' + lap(t), ...f].join(', '), s.w, sl)).slice(0, n).forEach((q, i) => p.text(q, s.x, s.y + 12 + i * 10, WH, sl, '#000')); }
    else {
      p.text((isToday(t) ? 'Today\'s track' : land) + ', about ' + lap(t) + ' a lap', s.x, s.y + 13, '#d8d8d8', sl, '#000'); const col = Math.ceil(Math.max(...f.map(q => long(q, sl)), 40)) + 8, two = col * 2 - 8 <= s.w ? col : s.w >> 1, room = Math.floor((b.rndprev.y - s.y - 28) / 10);
      if (f.length > room * 2) lines(f.join(', '), s.w, sl).slice(0, room).forEach((q, i) => p.text(q, s.x, s.y + 27 + i * 10, WH, sl, '#000')); else f.forEach((q, i) => p.text(q, s.x + (i & 1) * two, s.y + 27 + (i >> 1) * 10, WH, sl, '#000')); if (!f.length) p.text('An open road', s.x, s.y + 27, WH, sl, '#000');
      if (past.length > 1) p.text((at + 1) + ' of ' + past.length, s.x + s.w / 2, b.rndprev.y + ((b.rndprev.h - 8) >> 1), '#d8d8d8', sl, '#000', 'center');
    }
    const but = (id, w, green, off) => { p.press(b[id], off ? '' : w, { green, down: down === id }); if (off && w) p.text(w, b[id].x + b[id].w / 2, b[id].y + ((b[id].h - 9) >> 1) + 1, '#a8a8a8', sl, 0, 'center'); };
    if (past.length > 1 || L.side) for (const [id, d, ok] of [['rndprev', -1, at > 0], ['rndnext', 1, at < past.length - 1]]) { but(id, ''); const q = b[id]; p.arrow(q.x + ((q.w - 8) >> 1), q.y + ((q.h - 8) >> 1) + (down === id ? 1 : 0), d, ok ? WH : '#5c5c5c'); }
    but('rndnew', 'Another'); { const s = pad && UI.dev.sign('KeyR'), q = b.rndnew; if (s && !L.side) UI.dev.draw(p, s, q.x + 4, q.y + ((q.h - 11) >> 1) + (down === 'rndnew' ? 1 : 0)); } but('rnduse', 'Keep it'); but('rndrace', 'Race it', true); but('rndx', 'Close');
    for (const id of ['rndtab' + page, 'rndseed', 'rndday', 'rndcode', 'rndback', 'rndprev', 'rndnext', 'rndnew', 'rnduse', 'rndrace', 'rndx']) if (!m && me === id && !$(id).hidden) p.ring(b[id], id === 'rndseed' ? 1 : 2);
    if (m && hot && b[hot] && !$(hot).hidden && !/^rnd_/.test(hot)) p.hover(b[hot], hot === 'rndseed' ? 1 : 2);
    const q = L.lcd; p.display(q); let y = q.y + 3;
    if (told) { if (told.ok != null) p.icon(told.ok ? 'tick' : 'cross', q.x + 5, y + (told.ok ? 1 : 0), told.ok ? COL.greenLight : '#ff4040'); const k = told.ok == null ? 5 : 18; lines(told.t, q.w - k - 6, sl).slice(0, L.n).forEach((z, i) => p.text(z, q.x + k, y + i * 10, told.ok ? COL.greenLight : YEL, sl)); }
    else lines(help(me), q.w - 10, sl).slice(0, L.n).forEach((z, i) => p.text(z, q.x + 5, y + i * 10, COL.teal, sl));
    for (const i of [0, 1]) $('rndtab' + i).setAttribute('aria-selected', page === i); for (const r of ROWS.flat()) if (r.of) $('rnd_' + r.k).setAttribute('aria-label', r.label + ': ' + say(opt, r.k)[1]);
  }
  function help(me) {
    if (me === 'rndseed' && UI.dev.kind === 'pad' && !UI.by.mouse) return 'The track\'s seed. Press for a new one.';
    let id = UI.by.mouse ? hot : me; if (id && /^tile/.test(id)) return STYLES[+id.slice(4)][2]; if (id && /[<>]$/.test(id)) id = id.slice(0, -1);
    if (id && /^rnd_/.test(id)) { const k = id.slice(4); return say(opt, k)[2]; } const h = HELP[id] || say(opt, 'vibe')[2]; return typeof h === 'function' ? h() : h;
  }
  // (the map: a new one's road runs out from the start, in half a second; then its scenery, and the car going round, about a lap in ten seconds)
  const DRAW = 550; let fresh = 0; const calm = matchMedia('(prefers-reduced-motion: reduce)');
  function chartUp() {
    const t = cur(), q = calm.matches ? 1 : (performance.now() - fresh) / DRAW, X = L.map.x + 1, Y = L.map.y + 1; if (q >= 1) { c.drawImage(t.map.cv, X, Y); return car(); }
    c.drawImage(t.land.cv, X, Y); const r = t.g.route, n = Math.ceil(r.length * q); for (let i = 0; i < n; i++) { const x = r[i][0] * 3, y = r[i][1] * 3; c.drawImage(t.map.cv, x, y, 3, 3, X + x, Y + y, 3, 3); }
    const [x, y] = r[n - 1]; box(X + x * 3, Y + y * 3, 3, 3, WH);
  }
  function car() {
    const t = cur(), r = t.g.route, n = r.length, f = (Math.max(0, performance.now() - t0 - DRAW) / 1000 * Math.max(8, n / 10)) % n, i = Math.floor(f), a = r[i], z = r[(i + 1) % n], q = f - i, x = L.map.x + 1 + Math.round((a[0] + (z[0] - a[0]) * q + .5) * 3 - .5), y = L.map.y + 1 + Math.round((a[1] + (z[1] - a[1]) * q + .5) * 3 - .5);
    box(x - 2, y - 2, 5, 5, '#000'); box(x - 1, y - 1, 3, 3, '#ff3030'); box(x, y - 1, 1, 1, '#ffb0b0');
  }
  let last = 0; function run(now) { if (!dlg.open) return; requestAnimationFrame(run); if (now - last < 40 || !L || !cur() || !UI.ready()) return; last = now; chartUp(); }

  // ---- chosen
  const set = () => ROWS[1].filter(r => opt[r.k] !== 'auto').length;   // (how many of the extras are not the style's own)
  const stops = () => ['rndtab' + page, ...ROWS[page].flatMap(r => r.of ? ['rnd_' + r.k] : ['rndseed', 'rndday', 'rndcode']), ...(page && set() ? ['rndback'] : []), ...(past.length > 1 ? ['rndprev', 'rndnext'] : []), 'rndnew', 'rnduse', 'rndrace', 'rndx'];
  function turn(i, to) { page = i; told = null; hot = null; ROWS.forEach((l, j) => { for (const r of l) for (const id of r.of ? ['rnd_' + r.k] : ['rndseed', 'rndday', 'rndcode']) $(id).hidden = j !== i; }); $('rndback').hidden = !i; $(to || 'rndtab' + i).focus(); draw(); }
  function step(k, d) { const l = row(k).of, i = l.findIndex(q => q[0] === opt[k]), n = k === 'vibe' ? (i + d + l.length) % l.length : Math.max(0, Math.min(l.length - 1, i + d)); change(k, l[n][0]); }
  function hop(d) { if (at + d < 0 || at + d >= past.length) return tell(null, d < 0 ? 'This is the first one.' : 'This is the last one. Another makes a new one.'); at += d; told = null; Object.assign(opt, cur().asked); up(); }
  function typed() { if (doing) return;   // (the seed's box: a code, or a word)
    const v = $('rndseed').value, q = uncode(v), s = bare(v); if (q) { Object.assign(opt, q.o); add(make(q.seed)); $('rndseed').value = q.seed; return tell(true, 'That was a code. Here is the track.'); }
    if (/\bR\d-/i.test(v)) return tell(false, 'Not a code I know. Copy all of it.');   // (another version's, or part of one)
    if (!s) { $('rndseed').value = cur().seed; if (v.trim()) tell(false, 'Letters from A to Z and numbers, please.'); return; } $('rndseed').value = s; if (s !== cur().seed) { add(make(s)); tell(true, 'This is ' + s + '\'s own track.'); }
  }
  // (on your list: under its seed's name, or that with a number where the name is another track's)
  async function keep() {
    const t = cur(), base = t.seed.slice(0, 8); let n = base; const is = f => { const d = K.fileOf(f); return !!d && d.length === t.g.data.length && t.g.data.every((v, i) => v === d[i]); };
    for (let i = 2; K.exists(n + '.TRK') && !is(n + '.TRK'); i++) n = base.slice(0, 8 - String(i).length) + i;
    const r = await K.addFiles([new File([t.g.data], n + '.TRK')], async () => true, true); if (r.full.length) { tell(false, 'No room for it: this browser\'s store is full.'); return null; } if (!r.added.length) { tell(false, 'It could not be added.'); return null; }
    was = back = null; clearTimeout(wait); while (busy) await new Promise(q => setTimeout(q, 20)); await K.show(n, t.g.data); return { n, stays: r.kept };
  }
  let doing = false;
  async function take(race) { if (doing) return; doing = true; try { const k = await keep(); if (!k) return; close(); if (race) { raced = true; await K.race(); } else if (window.qolSay) qolSay(k.n + ' is on your list of tracks' + (k.stays ? '' : '. Gone when you close the page')); } finally { doing = false; } }
  const act = { rndtab0: () => turn(0), rndtab1: () => turn(1), rndprev: () => hop(-1), rndnext: () => hop(1), rndnew: another, rnduse: () => take(false), rndrace: () => take(true), rndx: () => close(),
    rndday() { const d = today(), i = past.findIndex(isToday); if (i >= 0) { at = i; Object.assign(opt, cur().asked); up(); } else { Object.assign(opt, d.o); add(make(d.seed)); } tell(true, 'The track of the day. Everybody has this one today.'); },
    async rndcode() {
      const s = code(cur()), link = LINK + '?track=' + s, words = 'Race me on ' + cur().seed.slice(0, 8) + ' in Stunts HD ' + link;
      if (coarse.matches && navigator.share) try { await navigator.share({ text: words }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
      try { await navigator.clipboard.writeText(words); tell(true, 'Copied, with a link to this very track. Paste it to a friend.'); } catch (_) { const e = $('rndseed'); e.value = s; e.focus(); e.select(); tell(null, coarse.matches ? 'Here it is: hold a finger on it, then Copy.' : 'Here it is, marked: press Ctrl+C, or Cmd+C on a Mac.'); } },
    rndback() { if (!set()) return tell(null, 'They all are already.'); for (const r of ROWS[1]) change(r.k, 'auto', true); told = null; $('rndtab1').focus(); add(make(cur().seed)); } };
  for (const id in act) $(id).addEventListener('click', () => { if (!doing) act[id](); });
  for (const r of ROWS.flat()) if (r.of) $('rnd_' + r.k).addEventListener('click', e => { if (doing) return; const q = $('rnd_' + r.k).getBoundingClientRect();
    if (!e.detail) return step(r.k, r.k === 'vibe' || say(opt, r.k) !== r.of[r.of.length - 1] ? 1 : -9);   // (Enter: the next, and round)
    const x = (e.clientX - q.left) / u; if (r.tiles) { const j = tiles().findIndex(z => e.clientX - q.left >= (z.x - L.b.rnd_vibe.x) * u && e.clientX - q.left < (z.x - L.b.rnd_vibe.x + z.w + 1) * u); if (j >= 0) change('vibe', STYLES[j][0]); } else { const w = L.b['rnd_' + r.k].w, l = r.of; if (x > w - 24) step(r.k, 1); else if (x > w - 126 && x < w - 101) step(r.k, -1); else if (x >= w - 101) step(r.k, say(opt, r.k) === l[l.length - 1] ? -9 : 1); } });   // (an arrow, or the word between them: the next, and round; its name does nothing)
  $('rndseed').addEventListener('change', typed); $('rndseed').addEventListener('focus', () => $('rndseed').select()); $('rndseed').addEventListener('paste', () => setTimeout(typed)); $('rndseed').addEventListener('input', () => { told = null; });

  dlg.addEventListener('focusin', () => { if (told && !doing) told = told.ok ? told : null; draw(); }); dlg.addEventListener('focusout', () => draw());
  const under = e => { const id = e.target.id; if (!UI.by.mouse || !els[id]) return null; if (id === 'rnd_vibe') { const x = e.offsetX / u + L.b.rnd_vibe.x, y = e.offsetY / u + L.b.rnd_vibe.y, j = tiles().findIndex(z => x >= z.x && x < z.x + z.w && y >= z.y); return j < 0 ? null : 'tile' + j; } if (/^rnd_/.test(id)) { const x = e.offsetX / u, w = L.b[id].w; return id + (x > w - 24 ? '>' : x > w - 126 && x < w - 101 ? '<' : ''); } return id; };
  dlg.addEventListener('pointermove', e => { const h = under(e); if (h === hot) return; hot = h; if (hot && told) told = null; draw(); }); dlg.addEventListener('pointerleave', () => { if (hot) { hot = null; draw(); } });
  UI.by.change(() => { if (!UI.by.mouse) hot = null; draw(); });
  dlg.addEventListener('pointerdown', e => { if (e.target.tagName === 'BUTTON') { down = e.target.id; draw(); } }); for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => { if (down) { down = null; draw(); } }, true);

  // ---- opened and closed
  const there = () => typeof view !== 'undefined' && !!view && !!view.previewView && !window.stuntsPicker && !window.stuntsBox && !window.stuntsEditor && !document.getElementById('setup');
  // (from the main menu too: over to the track menu, and the box opens there; one random race after another)
  const main = () => typeof ends !== 'undefined' && ends.at === 4 && !window.stuntsBox && !window.stuntsOptions && !document.getElementById('loading') && !document.getElementById('setup') && !document.querySelector('dialog[open]'); let coming = 0;
  const come = () => { if (performance.now() - coming < 4000) return; coming = performance.now(); K.menu(); };
  function open() {
    if (dlg.open || !there() || document.querySelector('dialog[open]')) return; const o = K.current(); if (!o.data) return;
    was = back || { name: o.name, data: o.data }; told = null; down = null; hot = null; UI.face(); fitBox(); dlg.showModal(); beside(true);
    // (the ones made before are still there, the last one looked at up again; the choices as last made here, not a code's)
    const q = sent && uncode(sent), had = !!sent; sent = '';
    // (out of the address: a reload would open it again)
    if (had) try { history.replaceState(null, '', location.pathname + location.search.replace(/([?&])track=[^&]*&?/, '$1').replace(/[?&]$/, '') + location.hash); } catch (_) {}
   
    if (q) { Object.assign(opt, q.o); add(make(q.seed)); } else if (cur()) { Object.assign(opt, cur().asked); up(); } else add(make(newSeed())); turn(0, q ? 'rndrace' : 'rndnew');
    if (q) tell(true, 'A friend sent you ' + q.seed.slice(0, 8) + '. Race it!'); else if (had) tell(false, 'That link has no code I know. Here is another track.'); requestAnimationFrame(run);
  }
  // (back: the track that is on its way back; opened again meanwhile, it is still the one to go back to, not the random one the game yet shows)
  let back = null; const eq = (a, b) => a.name === b.name && !!a.data && a.data.every((v, i) => v === b.data[i]);
  async function close() { if (!dlg.open) return; dlg.close(); beside(false); view.asideAt = null; clearTimeout(wait); if (was) { const w = back = was; was = null; while (busy) await new Promise(q => setTimeout(q, 20)); if (!dlg.open && there()) await K.show(w.name, w.data); for (let i = 0; i < 150 && back === w && !dlg.open && !eq(K.current(), w); i++) await new Promise(q => setTimeout(q, 20)); if (back === w && !dlg.open) back = null; } }
  opener.el.addEventListener('click', () => { pads = {}; if (there()) open(); else if (main()) come(); });
  dlg.addEventListener('cancel', e => { e.preventDefault(); if (!doing) close(); }); addEventListener('resize', () => { if (dlg.open) { fitBox(); draw(); } });
  let out = false; dlg.addEventListener('pointerdown', e => { out = e.target === dlg; }); dlg.addEventListener('click', e => { const o = out; out = false; if (e.target === dlg && o && !doing) close(); });   // (a click beside it closes it)

  // ---- the keys: while it is up they are its own, and none reach the game
  function move(d) { const l = stops(), i = l.indexOf(focus()); $(l[(i + d + l.length) % l.length]).focus(); }
  const PAIR = ['rndprev', 'rndnext', 'rndnew', 'rnduse', 'rndrace', 'rndx'];
  // (up and down go from line to line: the two arrows by the map are one, the buttons under it another)
  function line(d) { const l = [['rndtab' + page], ...ROWS[page].map(r => r.of ? ['rnd_' + r.k] : ['rndseed', 'rndday', 'rndcode']), ...(page && set() ? [['rndback']] : []), ...(past.length > 1 ? [['rndprev', 'rndnext']] : []), ['rndnew', 'rnduse', 'rndrace', 'rndx']], i = l.findIndex(q => q.includes(focus())), n = l[(i + d + l.length) % l.length]; $(n[0]).focus(); }
  function across(d) { const id = focus(); if (/^rndtab/.test(id)) return turn(page ? 0 : 1); if (/^rnd_/.test(id)) return step(id.slice(4), d); for (const g of [['rndseed', 'rndday', 'rndcode'], PAIR.slice(0, 2), PAIR.slice(2)]) { const i = g.indexOf(id); if (i >= 0) return void $(g[(i + d + g.length) % g.length]).focus(); } }
  const swallow = new Set();
  addEventListener('keyup', e => { if (swallow.delete(e.code)) { e.stopImmediatePropagation(); if (!/^(INPUT|BUTTON)$/.test(e.target.tagName)) e.preventDefault(); } }, true);
  addEventListener('keydown', e => {
    const k = e.code; if (!dlg.open) { if (k !== 'KeyR' || e.repeat || e.ctrlKey || e.altKey || e.metaKey || typing() || !(there() || main()) || document.querySelector('dialog[open]')) return; swallow.add(k); e.stopImmediatePropagation(); e.preventDefault(); if (there()) open(); else come(); return; }
    e.stopImmediatePropagation(); swallow.add(k); if (e.isComposing) return; if (doing) { e.preventDefault(); return; } const ed = document.activeElement, mark = ed.tagName === 'INPUT', mod = e.shiftKey || e.ctrlKey || e.metaKey || e.altKey, no = () => e.preventDefault();
    if (k === 'Escape') { no(); if (!e.repeat) close(); } else if (k === 'Tab') { no(); move(e.shiftKey ? -1 : 1); } else if (k === 'PageUp' || k === 'PageDown') { no(); if (!e.repeat) turn(page ? 0 : 1); }
    else if (/^Arrow(Up|Down)$/.test(k) && !mod) { no(); line(k === 'ArrowDown' ? 1 : -1); }
    else if (/^Arrow(Left|Right)$/.test(k) && !mod) { const d = k === 'ArrowRight' ? 1 : -1; if (mark && ed.value && !(d < 0 ? ed.selectionEnd === 0 : ed.selectionStart === ed.value.length || ed.selectionStart === 0 && ed.selectionEnd === ed.value.length)) return; no(); across(d); }
    else if (/Enter$/.test(k) && mark) { no(); if (!e.repeat) typed(); } else if (/^(Enter|NumpadEnter|Space)$/.test(k) && e.repeat && !mark) no(); else if (k === 'KeyR' && !mark && !mod) { no(); if (!e.repeat) another(); }
  }, true);
  // ---- and a gamepad's: the d-pad or the stick, A, B to close, the shoulder buttons for the pages, X for another
  let pads = {}, going = null, held = 0;
  function padIn(now) {
    const gp = navigator.getGamepads ? [...navigator.getGamepads()].find(g => g && g.connected) : null; if (!gp) return; const P = UI.dev.PAD.menu, dp = K.dpad(gp), b = i => !!(gp.buttons[i] && gp.buttons[i].pressed), x = gp.axes[0] || 0, y = gp.axes[1] || 0;
    const q = { u: dp.u || y < -.6, d: dp.d || y > .6, l: dp.l || x < -.6, r: dp.r || x > .6, a: b(0), x: b(1) || b(9), n: b(P.KeyR), p: b(P.PageUp) || b(P.PageDown) }, hit = k => q[k] && pads[k] === false;
    if (!dlg.open) { going = null; if (hit('n') && !document.querySelector('dialog[open]')) { if (there()) { UI.by.keys(); open(); } else if (main()) come(); } pads = q; return; }
    if (doing) { pads = q; return; } if (hit('u')) line(-1); if (hit('d')) line(1); if (hit('l')) across(-1); if (hit('r')) across(1); if (hit('p')) turn(page ? 0 : 1); if (hit('n') && !doing) another();
    // (what leaves the box, as the button is let go: held on, it was a key for the game)
    if (hit('a') && !doing) { const id = focus(); if (/^(rnduse|rndrace|rndx)$/.test(id)) going = id; else if (/^rnd_/.test(id)) step(id.slice(4), 1); else if (id === 'rndseed') another(); else if (act[id]) act[id](); } if (hit('x')) going = 'rndx';
    if (going && !q.a && !q.x) { const g = going; going = null; act[g](); } pads = q;
  }
  const loop = now => { requestAnimationFrame(loop); const on = there(); if (coming && on && view.previewShown) { coming = 0; open(); } else if (coming && now - coming > 5000) coming = 0; if (dlg.open && !doing && (window.stuntsEditor || window.stuntsPicker)) { was = null; dlg.close(); beside(false); view.asideAt = null; clearTimeout(wait); } window.stuntsRndNeed = opener.need; if (sent && !coming && main() && UI.ready()) come();
    const m = !on && raced && main(); opener.place((on || m) && !dlg.open, 0, m ? 0 : 1, 0, m ? 0 : K.opener.need); padIn(now); }; requestAnimationFrame(loop);
})();
