// Random track: a button on the track menu, beside Import / Export, and the box it opens, in the look of the Effects menu, drawn with the page's kit (ui.js).
// Above, what you choose: a style, a size and how hard, and on the second page how much of what; each change makes a track at once (trkgen.js). Below, the track
// itself: its name, a map with a car running round it and, behind the box, the game's own 3D overview, with its sky and its name (StuntsTracks.show: the worker's part).
// New makes the next; the ones before are kept to go back to. Save: it goes on your list and stays on the menu, for Let's Drive as any other.
// Send: a link to it for a friend. Closed otherwise, the track that was there is back.
// A track is made from a hidden seed and the choices, always the same one. Its name is the seed's at first; typed over, the track stays and only its name is another one.
// Its code (R1-000-WILDFOX, or R1-000-WILDFOX-EMMA once renamed) is in the link Send makes, and is read by Import's paste box too (qol.js), where the app has no links.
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
      { k: 'level', label: 'Difficulty', of: [['easy', 'Easy', 'Wide corners and a gentle road.'], ['medium', 'Medium', 'Some tight corners, some surprises.'], ['hard', 'Hard', 'Tight corners and wild roads.']] }],
    [{ k: 'jumps', label: 'Jumps', of: SOME('jumps') }, { k: 'loops', label: 'Loops', of: SOME('loops and corkscrews') }, { k: 'pipes', label: 'Tunnels', of: SOME('tunnels and pipes') }, { k: 'hills', label: 'Hills', of: SOME('hills') }, { k: 'lakes', label: 'Lakes', of: SOME('lakes') },
      { k: 'place', label: 'Place', of: [['auto', 'Auto', 'Where the style is at home.'], ['desert', 'Desert', 'Red rocks and cactuses.'], ['tropics', 'Tropics', 'Palms and green hills.'], ['alpine', 'Alpine', 'Snowy peaks and pines.'], ['city', 'City', 'A skyline and offices.'], ['country', 'Country', 'Barns, windmills and trees.']] }]];
  const PAGES = ['Style', 'Extras'], DEF = { vibe: 'classic', size: 'medium', level: 'medium', jumps: 'auto', loops: 'auto', pipes: 'auto', hills: 'auto', lakes: 'auto', place: 'auto' }, KEYS = Object.keys(DEF), row = k => ROWS.flat().find(r => r.k === k), has = (k, v) => row(k).of.some(q => q[0] === v);
  const store = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };
  const opt = Object.assign({}, DEF); try { const o = JSON.parse(localStorage.getItem('stunts-rnd')) || {}; for (const k of KEYS) if (has(k, o[k])) opt[k] = o[k]; } catch (_) {}

  // ---- names: two short words, no track's of yours (eight letters are all a track's file has). The seed of a new track is its name
  const ONE = 'WILD MAD HOT FAST BIG OLD RED COOL BOLD LOUD EPIC ODD TINY ICY SLY FLAT HIGH LOW LAZY EASY MEAN KEEN GOLD BLUE DARK SUN MOON STAR RUSH ZOOM TURBO NITRO MEGA SUPER LUCKY CRAZY DIZZY RUSTY DUSTY FUNKY'.split(' ');
  const TWO = 'FOX GOAT LOOP BEND RUN HILL MOOSE BEAR WOLF CAT DOG OWL CROW TOAD FROG CRAB HARE LYNX PUMA BULL RAM BEE ANT DUCK SWAN HAWK LAP LANE ROAD PASS PEAK CAPE BAY ROCK MILE DASH SPIN DRIFT TWIST FLIP'.split(' ');
  const pick = l => l[Math.floor(Math.random() * l.length)];
  function newSeed() { for (;;) { const s = pick(ONE) + pick(TWO); if (s.length <= 8 && !K.exists(s + '.TRK')) return s; } }
  const bare = s => s.normalize('NFD').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  // (the code: R1, a digit for each choice, the extras' only as far as one differs, the seed; and its name, if it is another one)
  const code = t => { const d = KEYS.map(k => row(k).of.findIndex(q => q[0] === t.o[k])).join(''); return 'R1-' + d.slice(0, 3) + d.slice(3).replace(/0+$/, '') + '-' + t.seed + (t.name === t.seed.slice(0, 8) ? '' : '-' + t.name); };
  function uncode(s) {
    // (with words round it too, as it was sent)
    const m = /\bR1-([0-9]{3,9})-([A-Z0-9]{1,10})(?:-([A-Z0-9]{1,8})(?![A-Z0-9]))?/.exec(s.toUpperCase()); if (!m) return null; const o = Object.assign({}, DEF);
    for (let i = 0; i < m[1].length; i++) { const q = row(KEYS[i]).of[+m[1][i]]; if (!q) return null; o[KEYS[i]] = q[0]; } return { o, seed: m[2], want: m[3] || m[2].slice(0, 8) };
  }

  // (what Send sends: the website opens this very track from it, and Import finds the code in it, pasted in the app)
  const LINK = 'https://stunts-recomp.pages.dev/stunts/';

  // ---- the tracks made, the one up now, and the one that was on the menu before
  let past = [], at = -1, was = null, wait = 0;
  let sent = (/[?&]track=([A-Za-z0-9-]+)/.exec(location.search) || [])[1] || '';   // (a friend's link)
  const cur = () => past[at];
  // (want: the name asked for; its name is that, or with a number where it is another track's of yours)
  function make(seed, o = opt, want = seed.slice(0, 8)) {
    const q = Object.assign({}, o); if (q.vibe === 'any') { let h = 7; for (const c of seed) h = (h * 31 + c.charCodeAt(0)) % 9973; q.vibe = STYLES[h % 6][0]; }
    const g = G(Object.assign({ seed }, q)); if (!g) return null;
    // (a copy of the game without that sky, Stunts 1.0 has no Alpine: under another; the game would stop at it)
    for (let i = 4; i >= 0 && K.noScenery(g.data); i--) g.data[900] = i;
    const d = g.data.slice(); d.fill(0, 0, 900); return { seed, want, o: q, asked: Object.assign({}, o), g, map: K.chart(g.data), land: K.chart(d) };
  }
  function add(t) { if (!t) return tell(false, 'That made no track. Press New.'); if (past.length > 29) past.shift(); past.push(t); at = past.length - 1; up(); }   // (always at the end: none is lost by going back)
  const free = (want, data) => { let n = want; const is = f => { const d = K.fileOf(f); return !!d && d.length === data.length && data.every((v, i) => v === d[i]); }; for (let i = 2; K.exists(n + '.TRK') && !is(n + '.TRK'); i++) n = want.slice(0, 8 - String(i).length) + i; return n; };
  function up(same) { const t = cur(); t.name = free(t.want, t.g.data); if (!same) { t0 = performance.now(); fresh = t0; } look(); const e = $('rndname'); if (document.activeElement !== e || same || UI.dev.kind === 'pad') e.value = t.name; clearTimeout(wait); wait = setTimeout(shown, 90); draw(); }   // (same: only its name is new)
  function look() { const r = cur().g.route, X = r.map(q => q[0]), Y = r.map(q => q[1]); view.asideAt = { x0: Math.min(...X) * 1024, x1: (Math.max(...X) + 1) * 1024, z0: -(Math.max(...Y) + 1) * 1024, z1: -Math.min(...Y) * 1024 }; }   // (where the road is: the 3D view goes there)
  // (on the track menu behind: the last one chosen, when the game has taken the one before)
  let busy = false, again = false;
  async function shown() {
    if (busy) { again = true; return; } busy = true;
    try { do { again = false; const t = cur(); if (t && dlg.open) await K.show(t.name, t.g.data); } while (again); } finally { busy = false; }
  }
  const change = (k, v) => { if (opt[k] === v) return; opt[k] = v; { let o = {}; try { o = JSON.parse(localStorage.getItem('stunts-rnd')) || {}; } catch (_) {} o[k] = v; store('stunts-rnd', JSON.stringify(o)); } told = null;
    // (another track, so another name; but one you typed stays)
    const t = cur(), own = t.want !== t.seed.slice(0, 8); add(make(newSeed(), opt, own ? t.want : undefined)); };
  const another = () => { told = null; add(make(newSeed())); };

  // ---- the page's part: a dialog, the canvas in it, and over it a button for each thing
  const css = document.createElement('style');
  css.textContent = `
    #trkrnd { border: 0; padding: 0; background: transparent; overflow: hidden auto; scrollbar-width: none; cursor: auto; outline: 0; max-width: 100vw; max-height: calc(100dvh - 4px);
      margin: auto max(calc(var(--u) * 6), env(safe-area-inset-right)) auto auto; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; }
    #trkrnd.tall { margin: auto auto max(6px, env(safe-area-inset-bottom)); }
    #trkrnd::backdrop { background: transparent; }
    #trkrnd .in { position: relative; }
    #trkrnd [hidden] { display: none; }
    #rndfacts { position: absolute; margin: 0; } #rndhold { position: absolute; left: 0; top: 0; width: 1px; height: 1px; padding: 0; border: 0; opacity: 0; resize: none; }
    #trkrnd button { position: absolute; padding: 0; border: 0; background: none; outline: 0; cursor: pointer; touch-action: manipulation; }
    #trkrnd input { position: absolute; box-sizing: border-box; margin: 0; border: 0; border-radius: 0; outline: 0; background: transparent; padding: calc(var(--u) * 2) calc(var(--u) * 5) 0; font: calc(var(--u) * 8)/calc(var(--u) * 10) stunts-slim, ui-monospace, Menlo, monospace;
      letter-spacing: 0; color: ${YEL}; caret-color: ${YEL}; text-transform: uppercase; touch-action: manipulation; user-select: text; -webkit-user-select: text; -webkit-text-size-adjust: none; text-size-adjust: none; }
    #trkrnd ::selection { background: ${COL.blue}; color: ${WH}; }
    #rndmsg { position: absolute; left: 0; top: 0; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); margin: 0; }`;
  document.head.appendChild(css);
  if (!UI.ICON.dice) UI.ICON.dice = ['.###########.', '#############', '##..#####..##', '##..#####..##', '#############', '#####...#####', '#####...#####', '#####...#####', '#############', '##..#####..##', '##..#####..##', '#############', '.###########.'];
  // ---- small pictures of the things on a track, a letter a colour, lit from the left and edged in black (what a button does is a white sign of the kit's, UI.ICON)
  const INK = { r: '#f03c3c', d: '#a01c1c', b: '#a8e0ff', k: '#101010', t: '#d8a070', s: '#98643c', l: '#ffe4bc', w: '#ffffff', g: '#a0a0ac', y: '#ffe040', o: '#c88c20', p: '#ff9c9c', G: '#5cb84c', h: '#a4ec90', D: '#2a7c30', E: '#185828', B: '#3070e0', c: '#a0d0ff', n: '#7c4c2c', i: '#c0d4f0' };
  const CAR = ['....rrrrr....', '...rbbrbbr...', '.rrrrrrrrrrr.', 'rrrrrrrrrrrry', 'ddkkdddddkkdd', '..kk.....kk..'];
  const PART = {
    jumps: ['...........rrr...', '..........rbbbr..', '........rrrrrrrrr', '........rggrrrggr', '.....l...gg...gg.', '....lts..........', '...ltts..........', '..lttts..........', '.ltttts..........', 'lttttts..........'],
    loops: ['....wwwwwww....', '...ww.....gg...', '..ww.......gg..', '..ww.......gg..', '..ww.......gg..', '...ww.....gg...', '....ww...gg....', '.....ww.gg.....', 'wwwwwwwggwwwwww'],
    pipes: ['....lllll....', '..lltttttss..', '.llttkkkttss.', '.lttkkkkktts.', 'lltkkkkkkktss', 'lltkykkkyktss', 'lltkkkkkkktss', 'lltkkkkkkktss'],
    hills: ['..........hh....', '.........hhGG...', '...hhh..hhGGGG..', '..hhGGGhhGGGGGD.', '.hhGGGGGGGGGGGD.', 'hhGGGGGGGGGGGGDD'],
    lakes: ['.....cccccc.....', '...ccBBBBBBBB...', '.cBBBcccBBBBBBB.', 'cBBBBBBBBBBccBBB', '.BBBBccBBBBBBBB.', '...BBBBBBBBBB...'],
    place: ['...hhhG...', '.hhhGGGGG.', '.hhGGGGGD.', 'hhGGGGGGDD', '.GGGGGGDD.', '..GGGDDD..', '....nn....', '....nn....', '...nnnn...'],
    time: ['..wwwww..', '.wwwkwww.', 'wwwwkwwwg', 'wwwwkwwwg', 'wwwwkkkwg', 'wwwwwwwwg', 'wwwwwwwgg', '.wwwwwgg.', '..ggggg..'],
    pencil: ['......pp.', '.....gppp', '....yygpp', '...yyyog.', '..yyyoo..', '.yyyoo...', '.lyoo....', '.llo.....', 'k........'] };
  const part = (k, x, y, edge = '#000') => { const q = PART[k], on = (i, j) => q[j] && q[j][i] && q[j][i] !== '.'; for (let j = -1; j <= q.length; j++) for (let i = -1; i <= q[0].length; i++) if (on(i, j)) box(x + i, y + j, 1, 1, INK[q[j][i]]); else if (edge && (on(i - 1, j) || on(i + 1, j) || on(i, j - 1) || on(i, j + 1))) box(x + i, y + j, 1, 1, edge); };
  const opener = UI.opener('rndbtn', 'Random', 'dice', 'Random track (R)', 'KeyR', 'Random track'); K.row = [K.bin, opener, K.opener];
  K.random = s => { const q = uncode(s), t = q && make(q.seed, q.o, q.want); return t ? { name: free(t.want, t.g.data), data: t.g.data } : null; };   // (for Import's paste box)
  const dlg = document.createElement('dialog'); dlg.id = 'trkrnd'; dlg.setAttribute('aria-label', 'Random track');
  const inn = document.createElement('div'), art = UI.sheet(), c = art.c; inn.className = 'in'; inn.appendChild(art.cv);
  const els = {}, $ = id => els[id], mk = (id, tag, label) => { const e = document.createElement(tag); if (tag === 'button') e.type = 'button'; e.id = id; e.setAttribute('aria-label', label); els[id] = e; inn.appendChild(e); return e; };
  PAGES.forEach((n, i) => mk('rndtab' + i, 'button', n)); ROWS.flat().forEach(r => mk('rnd_' + r.k, 'button', r.label)); mk('rndname', 'input', 'The track\'s name. Type another to rename it'); mk('rndfacts', 'p', '').setAttribute('role', 'img');
  for (const [id, l, t = l] of [['rndprev', 'The track before'], ['rndnew', 'New track', 'New track (R)'], ['rndnext', 'The track after'], ['rnduse', 'Save it', 'Save it on your list of tracks'], ['rndsend', 'Send it to a friend', 'Send a friend a link to it'], ['rndx', 'Back', 'Back to the track you had, nothing saved']]) mk(id, 'button', l).title = t;
  { const e = $('rndname'); e.type = 'text'; e.maxLength = 8; e.title = 'Rename it'; e.spellcheck = false; for (const [k, v] of [['autocomplete', 'off'], ['autocapitalize', 'characters'], ['autocorrect', 'off'], ['enterkeyhint', 'done']]) e.setAttribute(k, v); }
  const hold = mk('rndhold', 'textarea', 'The link'); hold.readOnly = true; hold.tabIndex = -1;
  const msg = document.createElement('p'); msg.id = 'rndmsg'; msg.setAttribute('role', 'status'); inn.appendChild(msg); dlg.appendChild(inn); document.body.appendChild(dlg);
  for (const ev of ['pointerdown', 'pointerup', 'pointermove', 'click']) dlg.addEventListener(ev, e => e.stopPropagation());   // (not the game's mouse)
  const coarse = matchMedia('(pointer: coarse)');

  // ---- where things stand, in dots; u: a dot's size on the page. t: a finger's width in dots; side: a phone on its side, the map beside the choices
  const MAP = 90, CARD = ['rndname', 'rndprev', 'rndnew', 'rndnext'], FOOT = ['rnduse', 'rndsend', 'rndx']; let u = 2, L = null, page = 0, hot = null, down = null, told = null, t0 = 0, lastW = 0;
  function layout(t, side) {
    const w = 250, X = side ? 5 : 7, m = MAP + 2, l = { side, w: side ? X * 2 + w + 6 + 112 : 264, b: {} }, b = l.b, bh = Math.max(18, t); let y = side ? 5 : 6;
    if (!side) { l.title = { x: X, y, w, h: 13 }; y += 17; }
    const th = Math.max(18, t); PAGES.forEach((_, i) => { const k = (w - 2) / 2; b['rndtab' + i] = { x: X + i * (k + 2), y, w: k, h: th }; }); y += th + 4;
    // (what you choose: the style's pictures, then lines; on the second page lines alone. Both pages one height; on its side as high as the track beside it leaves)
    const nh = Math.max(16, t), card = side ? nh + 3 + m + 3 + 26 + 6 + bh : Math.max(m, nh + 31 + bh), H = side ? card - th - 4 - 4 - bh : Math.max(96, 6 * Math.min(24, t)), ph = Math.min(H - 2 * Math.max(18, t), side ? 64 : 72), rh = (H - ph) / 2;
    l.body = { x: X, y, w, h: H }; b.rnd_vibe = { x: X, y, w, h: ph }; b.rnd_size = { x: X, y: y + ph, w, h: Math.floor(rh) }; b.rnd_level = { x: X, y: y + ph + Math.floor(rh), w, h: Math.ceil(rh) };
    ROWS[1].forEach((r, i) => { const a = Math.round(H * i / 6), z = Math.round(H * (i + 1) / 6); b['rnd_' + r.k] = { x: X, y: y + a, w, h: z - a }; }); y += H + 4;
    // (the track: its name, what is in it, and the way to others, beside its map; on its side over and under it)
    const nav = (x, y, n) => { const a = Math.max(20, Math.min(28, t)); let at = x; for (const [id, q] of [['rndprev', a], ['rndnew', n - 2 * a - 4], ['rndnext', a]]) { b[id] = { x: at, y, w: q, h: bh }; at += q + 2; } };
    if (side) {
      const x = X + w + 6, n = 112; b.rndname = { x, y: 5, w: n, h: nh }; l.map = { x: x + ((n - m) >> 1), y: 5 + nh + 3, w: m, h: m }; const q = l.map.y + m + 3; l.say = { x, y: q, w: n, h: 26 }; l.msg = { x, y: q - 32, w: n, h: 58 }; nav(x, q + 32, n); l.h = 5 + card + 5;
    } else {
      l.card = { x: X, y, w, h: card + 6 }; l.map = { x: X + 3, y: y + 3 + ((card - m) >> 1), w: m, h: m }; const x = X + m + 10, n = X + w - 3 - x, lab = 42; l.lab = { x, y: y + 3 }; b.rndname = { x: x + lab, y: y + 3, w: n - lab, h: nh }; nav(x, y + 3 + card - bh, n);
      const q = y + 3 + nh, z = b.rndnew.y - q; l.say = { x, y: q + ((z - 26) >> 1), w: n, h: 26 }; l.msg = { x, y: q + 3, w: n, h: z - 6 }; y += card + 10;
    }
    const k = (w - 4) / 3, fy = side ? l.h - 5 - bh : y; FOOT.forEach((id, i) => { const a = Math.round(i * (k + 2)); b[id] = { x: X + a, y: fy, w: Math.round(i * (k + 2) + k) - a, h: bh }; }); if (!side) l.h = y + bh + 7;
    b.rndfacts = l.say; return l;
  }
  function fitBox() {
    const ww = innerWidth, wh = innerHeight, dpr = devicePixelRatio || 1, tall = ww < wh * .8, touch = coarse.matches; let best = null; lastW = ww;
    const fits = (px, sides) => v => sides.map(s => layout(Math.ceil(px / v), s)).find(l => l.w * v <= (tall ? ww - 12 : touch ? ww - 24 : l.side ? ww * .72 : Math.max(ww * .415, Math.min(ww * .53, 528), Math.min(ww - 16, 416))) && l.h * v <= wh - (l.side ? 8 : 14));
    for (const px of touch ? [40, 34, 28] : [0]) best = best || UI.dots(fits(px, [false]), touch ? 1.3 : dpr > 1.5 ? 1.6 : 1.5) || UI.dots(fits(px, [false, true]));
    if (!best) { const v = Math.max(1, Math.min(1.5, (ww - 12) / 264)); best = [v, layout(touch ? Math.ceil(34 / v) : 0, ww > 370 * v)]; }   // (no room for all of it: it scrolls)
    [u, L] = best; art.size(L.w, L.h, u); dlg.style.setProperty('--u', u + 'px'); dlg.classList.toggle('tall', tall);
    if (dlg.open) beside(true);
    for (const id in L.b) { const b = L.b[id], e = $(id).style; e.left = b.x * u + 'px'; e.top = b.y * u + 'px'; e.width = b.w * u + 'px'; e.height = b.h * u + 'px'; }
  }
  // (the 3D track out from behind the box: hires-view.js, renderPreview; not where the box lies under it, an upright phone)
  function beside(on) { const g = document.getElementById('gl').getBoundingClientRect(), r = dlg.getBoundingClientRect(); view.asideTo = on && g.width && !dlg.classList.contains('tall') ? Math.max(0, Math.min(.6, (g.right - Math.max(g.left, r.left)) / g.width)) : 0; }
  const tiles = () => { const b = L.b.rnd_vibe, n = STYLES.length, w = (b.w - 4) / n; return STYLES.map((_, i) => { const x = Math.round(b.x + 2 + i * w); return { x, y: b.y + 2, w: Math.round(b.x + 2 + (i + 1) * w) - x - 1, h: b.h - 5 }; }); };

  // ---- drawn. The styles' pictures: a bit of road under each one's sky, and what it is known for
  const { box, round } = art;
  // all seven the same way: a sky in bands, a ridge with the light on its crest, land, and the road coming to you from the middle, its lines longer the nearer they are
  const PIC = { classic: ['#3f8ee8', '#b8dcff', '#75bf62', '#338a30'], stunts: ['#3c50c8', '#f8a878', '#9c6454', '#3c8a34'], speed: ['#4868d8', '#ffdc98', '#c88c54', '#b89450'], rally: ['#4a90d8', '#d8ecff', '#80a850', '#5c8834'], winter: ['#5c80bc', '#dce8f8', '#b0c8e8', '#f0f4fc'], city: ['#24306c', '#e08c88', '#343c60', '#6c7078'], any: ['#202050', '#5050a8', '#30306c', '#282858'] };
  const mixc = (a, b, f) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - f) + parseInt(b.slice(i, i + 2), 16) * f).toString(16).padStart(2, '0')).join('');
  const SPOT = {
    cloud: ['...www....', '.wwwwwww..', 'wwwwwwwwww'],
    sun: ['..yyy..', '.yyyyy.', 'yyyyyyy', 'yyyyyyy', 'yyyyyyy', '.yyyyy.', '..yyy..'],
    bush: ['..hhG..', '.hGGGD.', 'GGGGDDD'], rock: ['..lt..', '.lttts', 'ltttss'],
    pine: ['...D...', '..DDE..', '..DDE..', '.DDDEE.', '..DDE..', '.DDDEE.', 'DDDDEEE', '...n...'],
    snowy: ['...w...', '..wwi..', '..DDE..', '.wwwii.', '..DDE..', '.wwwwi.', 'DDDDEEE', '...n...'],
    lamp: ['yy..', '..g.', '..g.', '..g.', '..g.', '..g.', '..g.'], lamp2: ['..yy', '.g..', '.g..', '.g..', '.g..', '.g..', '.g..'],
    ask: ['..yyyyy..', '.yyyyyyy.', 'yyy...yyy', 'yy.....yy', '......yyy', '.....yyy.', '....yyy..', '....yy...', '....yy...', '.........', '....yy...', '....yy...'] };
  function picture(k, X, Y, w, h) {
    const [top, low, hill, land] = PIC[k], hz = Math.round(h * .52), dot = (x, y, col, a = 1, b = 1) => { const x1 = Math.max(0, x), y1 = Math.max(0, y), x2 = Math.min(w, x + a), y2 = Math.min(h, y + b); if (x2 > x1 && y2 > y1) box(X + x1, Y + y1, x2 - x1, y2 - y1, col); };
    const put = (q, x, y, one) => q.forEach((r, j) => [...r].forEach((z, i) => { if (z !== '.') dot(x + i, y + j, one || INK[z]); })), at = f => Math.round(w * f);
    for (let y = 0; y < (k === 'any' ? h : hz); y++) dot(0, y, mixc(top, low, Math.floor(y / (k === 'any' ? h : hz) * 8) / 7), w);
    if (k === 'any') { for (const [x, y] of [[.12, .1], [.8, .07], [.5, .16], [.88, .36], [.1, .46], [.84, .66], [.14, .78], [.6, .9]]) dot(at(x), Math.round(h * y), '#c0c0ff'); const x = (w - 9) >> 1, y = (h - 12) >> 1; put(SPOT.ask, x + 1, y + 1, '#000'); put(SPOT.ask, x, y); return; }
    if (k === 'classic') { put(SPOT.cloud, at(.5), at(.2)); put(SPOT.cloud, at(-.1), at(.42)); } if (k === 'rally') put(SPOT.cloud, at(.1), at(.24)); if (k === 'speed') put(SPOT.sun, at(.14), hz - 13);
    // (the ridge; the city's is its buildings, with lights on)
    const TALL = [7, 7, 7, 7, 12, 12, 12, 12, 9, 9, 9, 6, 6, 6, 15, 15, 15, 15, 15, 8, 8, 8, 12, 12, 12, 12, 7, 7, 7, 10, 10, 10, 10];
    for (let x = 0; x < w; x++) { const f = x / w, t = k === 'city' ? TALL[Math.floor(f * 33)] : Math.round(h * ({ winter: .1, speed: .07 }[k] || .11) * (Math.sin(f * 7 + ({ stunts: 2.4, speed: 3.6, rally: 4.4, winter: .6 }[k] || 1)) * .45 + .9)); dot(x, hz - t, hill, 1, t); dot(x, hz - t, k === 'winter' ? WH : mixc(hill, '#ffffff', k === 'city' ? .2 : .35)); }
    if (k === 'city') for (let y = hz - 13; y < hz - 1; y += 2) for (let x = 1; x < w; x++) { const q = Math.floor(x / w * 33), t = TALL[q]; if (t > hz - y + 1 && TALL[q - 1] === t && TALL[q + 1] === t && (x * 7 + y * 3) % 5 < 2) dot(x, y, '#ffe070'); }
    dot(0, hz, land, w, h - hz); dot(0, hz, mixc(land, '#000000', k === 'winter' ? .08 : .18), w, 1);
    if (k === 'stunts') {   // (a car in the air between two ramps, from the side)
      const g = h - 5, up = Math.round(h * .24), a = at(.33); dot(0, g, '#585864', w, 5); dot(0, g, '#8c8c98', w, 1);
      for (const m of [0, 1]) for (let x = 0; x < a; x++) { const t = Math.round(up * (x + 1) / a), X0 = m ? w - 1 - x : x; dot(X0, g - t, m ? '#b47c50' : '#c89060', 1, t); dot(X0, g - t, INK.l); if (x === a - 1) dot(X0, g - t, m ? INK.l : INK.s, 1, t); }
      put(CAR, (w - 13) >> 1, g - up - Math.round(h * .2)); return;
    }
    const road = { rally: '#b47c44', winter: '#a4d0ec' }[k] || '#50505c', side = { rally: '#94602c', winter: '#d0e4f4', city: '#9ca0a8' }[k] || '#7c7c88', n = h - hz - 1;
    for (let y = hz + 1; y < h; y++) {
      const f = (y - hz - .5) / n, r = Math.max(.5, f * w * (k === 'city' ? .36 : .28)), m = w / 2 + w * ({ classic: -.2, speed: .3, rally: 0, winter: .12 }[k] || 0) * (1 - f) * (1 - f) + (k === 'rally' ? Math.sin(f * 5.4) * w * .13 : 0), a = Math.round(m - r), b = Math.round(m + r), far = Math.floor(2.6 / (f + .16)) & 1, kerb = Math.floor(6 / (f + .2)) & 1;
      dot(a, y, road, b - a); if (b - a > 3) { const e = Math.max(1, Math.round(f * (k === 'speed' ? 2.4 : 1.4))), col = k === 'speed' ? kerb ? '#e83838' : WH : side; dot(a - (k === 'speed' ? e : 0), y, col, e); dot(b - (k === 'speed' ? 0 : e), y, col, e); }
      if (k !== 'rally' && k !== 'winter' && far && b - a > 2) dot(Math.round(m - .5), y, YEL, f > .6 ? 2 : 1);
      if (k === 'rally' && b - a > 6) for (const q of [-.35, .35]) dot(Math.round(m + r * q - .5), y, '#9c6834');   // (ruts)
    }
    if (k === 'classic') put(PART.place, at(.66), hz - 5); if (k === 'speed') { put(SPOT.rock, at(.06), hz + 7); put(SPOT.rock, at(.84), h - 9); }
    if (k === 'rally') { put(SPOT.bush, at(.02), hz + 4); put(SPOT.bush, at(.8), h - 9); put(SPOT.pine, at(.78), hz - 5); } if (k === 'city') { put(SPOT.lamp2, at(.04), hz + 6); put(SPOT.lamp, at(.86), hz + 6); }
    if (k === 'winter') { put(SPOT.snowy, at(.02), hz - 3); put(SPOT.snowy, at(.79), hz - 4); put(SPOT.snowy, at(-.03), hz + 9); put(SPOT.snowy, at(.84), hz + 10); for (const [x, y] of [[.1, .08], [.42, .05], [.74, .11], [.26, .2], [.58, .24], [.9, .28], [.06, .32], [.4, .37], [.72, .4]]) dot(at(x), Math.round(h * y), WH); }
  }
  const say = (o, k) => row(k).of.find(q => q[0] === o[k]) || row(k).of[0], many = (n, one, more = one + 's') => n + ' ' + (n === 1 ? one : more);
  // (about how long a lap takes: seconds a square of road, measured with the game's own opponents on 76 of them)
  const lap = t => { const s = Math.round(t.g.length * { classic: 1.74, stunts: 1.6, speed: 1.4, rally: 1.75, winter: 1.95, city: 1.62 }[t.o.vibe] / 5) * 5; return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  // (what is in it, in words: for who cannot see the pictures, and under the mouse)
  const facts = t => { const w = t.g.words; return [say(t.o, 'vibe')[1], t.map.land, 'about ' + lap(t) + ' a lap', ...[[w.jumps, 'jump'], [w.loops, 'loop'], [w.corkscrews, 'corkscrew'], [w.pipes, 'pipe'], [w.tunnels, 'tunnel'], [w.banks, 'banked bend'], [w.bridges, 'bridge'], [w.crossings, 'crossing']].filter(q => q[0]).map(q => many(...q))].join(', '); };
  // (a word on the last deed, over the facts for some seconds: none of them is there all the time)
  let hush = 0; function tell(ok, t) { told = { ok, t }; msg.textContent = ''; msg.textContent = t; clearTimeout(hush); hush = setTimeout(() => { told = null; draw(); }, 6000); draw(); }
  const focus = () => document.activeElement && document.activeElement.id;
  function draw() {
    if (!dlg.open || !L || !UI.ready() || !cur()) return;
    const p = art, def = UI.wide(), sl = UI.slim(), b = L.b, t = cur(), me = focus(), m = UI.by.mouse, pad = UI.dev.kind === 'pad';
    c.clearRect(0, 0, L.w, L.h); p.panel(0, 0, L.w, L.h); if (L.title) p.title(L.title, 'Random track');
    PAGES.forEach((n, i) => { const q = b['rndtab' + i], on = page === i, k = i && set(); p.button(q.x, q.y, q.w, q.h, on, on); p.text(k ? n + ' (' + k + ')' : n, q.x + q.w / 2, q.y + ((q.h - 8) >> 1) + (on ? 1 : 0), k && !on ? YEL : WH, sl, on ? COL.greenDark : '#000', 'center'); const s = pad && UI.dev.sign(i ? 'PageDown' : 'PageUp'); if (s) UI.dev.draw(p, s, i ? q.x + q.w - s.w - 5 : q.x + 5, q.y + ((q.h - 11) >> 1) + (on ? 1 : 0)); });
    const plate = q => p.sunk({ x: q.x - 1, y: q.y - 1, w: q.w + 2, h: q.h + 2 }, COL.plate); plate(L.body); if (L.card) plate(L.card);
    ROWS[page].forEach((r, i) => {
      const id = 'rnd_' + r.k, q = b[id], y = q.y + ((q.h - 8) >> 1); if (i) p.rule(q.x + 1, q.y - 1, q.w - 2); if (!m && me === id) box(q.x, q.y, q.w, q.h, COL.focus);
      if (r.tiles) tiles().forEach((z, j) => { const on = r.of[j][0] === opt.vibe, h = z.h - 11; round(z.x, z.y, z.w, z.h, on ? WH : '#000', 1); box(z.x + 1, z.y + 1, z.w - 2, z.h - 2, on ? COL.green : '#444'); picture(r.of[j][0], z.x + 1, z.y + 1, z.w - 2, h); p.text(r.of[j][1], z.x + Math.max(1, (z.w - long(r.of[j][1], sl)) >> 1), z.y + h + 2, on ? WH : '#d4d4d4', sl, on ? COL.greenDark : 0); if (m && hot === 'tile' + j) p.hover(z, 1); });
      else {
        const k = PART[r.k]; if (k) part(r.k, q.x + 5 + ((17 - k[0].length) >> 1), q.y + ((q.h - k.length) >> 1)); p.text(r.label, q.x + (k ? 28 : 5), y, WH, def, '#000');
        const o = say(opt, r.k), n = r.of.indexOf(o), x1 = q.x + q.w - 13, x0 = x1 - 104; p.text(o[1], (x0 + 8 + x1) >> 1, y, page && !n ? '#c8c8c8' : YEL, def, '#000', 'center'); const lit = m && hot && hot.startsWith(id) ? hot.slice(-1) : '';
        p.arrow(x0, y, -1, n > 0 ? lit === '<' ? YEL : COL.greenLight : '#525252'); p.arrow(x1, y, 1, n < r.of.length - 1 ? lit === '>' ? YEL : COL.greenLight : '#525252');
      }
      if (!m && me === id) p.mark(q);
    });
    // ---- the track: its name, in a black box to type in
    p.display(L.map); chartUp(); { const q = b.rndname; if (L.lab) p.text('Name', L.lab.x, q.y + ((q.h - 8) >> 1), WH, def, '#000'); p.display(q); if (me !== 'rndname') part('pencil', q.x + q.w - 14, q.y + ((q.h - 9) >> 1), 0); }
    if (told) {
      const q = L.msg, k = told.ok == null ? 5 : 18, l = lines(told.t, q.w - k - 5, sl).slice(0, Math.floor((q.h - 4) / 10)), h = l.length * 10 + 6, y = q.y + Math.max(0, L.side ? q.h - h : (q.h - h) >> 1); p.display({ x: q.x, y, w: q.w, h });
      if (told.ok != null) p.icon(told.ok ? 'tick' : 'cross', q.x + 5, y + 4, told.ok ? COL.greenLight : '#ff4040'); l.forEach((z, i) => p.text(z, q.x + k, y + 4 + i * 10, told.ok ? COL.greenLight : YEL, sl));
    } else {
      // (where it is and how long a lap takes; under it what is on it: a picture each, and how many)
      const s = L.say, w = t.g.words, a = opt.vibe === 'any' ? say(t.o, 'vibe')[1] + ', ' + t.map.land : t.map.land, x = s.x + long(a, sl) + 9; p.text(a, s.x, s.y + 1, WH, sl, '#000'); part('time', x + 1, s.y); p.text(lap(t), x + 14, s.y + 1, WH, sl, '#000');
      const l = [['jumps', w.jumps], ['loops', w.loops + w.corkscrews], ['pipes', w.pipes + w.tunnels]].filter(q => q[1]), wide = l.reduce((n, q) => n + PART[q[0]][0].length + 4 + long(String(q[1]), sl), 0), gap = Math.min(14, Math.floor((s.w - wide) / Math.max(1, l.length - 1))); let at = s.x;
      for (const [k, n] of l) { const r = PART[k]; part(k, at + 1, s.y + 16 + ((9 - r.length) >> 1)); at += r[0].length + 4; p.text(String(n), at, s.y + 17, WH, sl, '#000'); at += long(String(n), sl) + gap; }
    }
    { const e = $('rndfacts'), f = facts(t); if (e.title !== f) { e.title = f; e.setAttribute('aria-label', f); } }
    for (const [id, d, ok] of [['rndprev', -1, at > 0], ['rndnext', 1, at < past.length - 1]]) { const q = b[id]; p.press(q, '', { down: ok && down === id }); p.arrow(q.x + ((q.w - 8) >> 1), q.y + ((q.h - 8) >> 1) + (ok && down === id ? 1 : 0), d, ok ? WH : '#5c5c5c'); $(id).setAttribute('aria-disabled', !ok); }
    { const q = b.rndnew, dn = down === 'rndnew', word = q.w > 44, n = word ? 13 + 5 + long('New', sl) : 13, x = q.x + ((q.w - n) >> 1), f = dn ? 1 : 0, s = pad && UI.dev.sign('KeyR'); p.press(q, '', { down: dn }); if (s) UI.dev.draw(p, s, x + 1, q.y + ((q.h - 11) >> 1) + f); else p.icon('dice', x, q.y + ((q.h - 13) >> 1) + f, WH, '#000'); if (word) p.text('New', x + 18, q.y + ((q.h - 8) >> 1) + f, WH, sl, '#000'); }
    for (const [id, w] of [['rnduse', 'Save'], ['rndsend', 'Send'], ['rndx', 'Back']]) p.press(b[id], w, { green: id === 'rnduse', down: down === id });
    for (const id of ['rndtab' + page, ...CARD, ...FOOT]) if (!m && me === id) p.ring(b[id], id === 'rndname' ? 1 : 2);
    if (m && hot && b[hot] && !/^rnd_|^rndfacts/.test(hot)) p.hover(b[hot], hot === 'rndname' ? 1 : 2);
    for (const i of [0, 1]) $('rndtab' + i).setAttribute('aria-selected', page === i); for (const r of ROWS.flat()) { const o = say(opt, r.k), z = r.tiles && hot && /^tile/.test(hot) ? STYLES[+hot.slice(4)] : o, e = $('rnd_' + r.k), l = r.label + ', ' + o[1] + '. ' + o[2]; if (e.title !== z[2]) e.title = z[2]; if (e.getAttribute('aria-label') !== l) e.setAttribute('aria-label', l); }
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
  const stops = () => ['rndtab' + page, ...ROWS[page].map(r => 'rnd_' + r.k), ...CARD, ...FOOT];
  function turn(i, to) { page = i; told = null; hot = null; ROWS.forEach((l, j) => { for (const r of l) $('rnd_' + r.k).hidden = j !== i; }); $(to || 'rndtab' + i).focus(); draw(); }
  function step(k, d) { const l = row(k).of, i = l.findIndex(q => q[0] === opt[k]), n = k === 'vibe' ? (i + d + l.length) % l.length : Math.max(0, Math.min(l.length - 1, i + d)); change(k, l[n][0]); }
  function hop(d) { if (at + d < 0 || at + d >= past.length) return; at += d; told = null; Object.assign(opt, cur().asked); up(); }
  // (the name's box: another name, the same track. An empty one, or none of its letters there are: as it was)
  function typed() {
    const e = $('rndname'), v = bare(e.value), t = cur(); if (doing || !t) return; if (!v || v === t.name) { e.value = t.name; return; }
    t.want = v; up(true); if (t.name !== v) tell(null, 'You have ' + v + ' already. This is ' + t.name + '.'); else if (told) { told = null; draw(); }
  }
  const friend = q => { Object.assign(opt, q.o); add(make(q.seed, opt, q.want)); };   // (a code's track)
  // (on your list, under its name)
  async function keep() {
    const t = cur(), n = t.name = free(t.want, t.g.data);
    const r = await K.addFiles([new File([t.g.data], n + '.TRK')], async () => true, true); if (r.full.length) { tell(false, 'No room. This browser\'s store is full.'); return null; } if (!r.added.length) { tell(false, 'It could not be added.'); return null; }
    was = back = null; clearTimeout(wait); while (busy) await new Promise(q => setTimeout(q, 20)); await K.show(n, t.g.data); return { n, stays: r.kept };
  }
  let doing = false;
  async function save() { if (doing) return; typed(); doing = true; try { const k = await keep(); if (!k) return; close(); if (window.qolSay) qolSay(k.n + ' saved' + (k.stays ? '' : '. Gone when you close the page')); } finally { doing = false; } }
  const act = { rndtab0: () => turn(0), rndtab1: () => turn(1), rndprev: () => hop(-1), rndnext: () => hop(1), rndnew: another, rnduse: save, rndx: () => close(),
    async rndsend() {
      typed(); const link = LINK + '?track=' + code(cur()), words = 'Race me on ' + cur().name + ' in Stunts HD ' + link, done = () => tell(true, 'Copied. Paste it to a friend.');
      if (coarse.matches && navigator.share) try { await navigator.share({ text: words }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
      try { await navigator.clipboard.writeText(words); return done(); } catch (_) {}
      // (a browser that won't: the older way; or it lies there marked, for the keys)
      hold.value = words; hold.focus(); hold.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (_) {} if (ok || coarse.matches) { $('rndsend').focus(); return ok ? done() : tell(false, 'This browser would not copy it.'); }
      tell(null, 'Now press Ctrl+C, or Cmd+C on a Mac.');
    } };
  hold.addEventListener('copy', () => setTimeout(() => { if (focus() === 'rndhold') { $('rndsend').focus(); tell(true, 'Copied. Paste it to a friend.'); } }));
  for (const id in act) $(id).addEventListener('click', () => { if (!doing) act[id](); });
  for (const r of ROWS.flat()) $('rnd_' + r.k).addEventListener('click', e => { if (doing) return; const q = $('rnd_' + r.k).getBoundingClientRect();
    if (!e.detail) return step(r.k, r.k === 'vibe' || say(opt, r.k) !== r.of[r.of.length - 1] ? 1 : -9);   // (Enter: the next, and round)
    const x = (e.clientX - q.left) / u; if (r.tiles) { const j = tiles().findIndex(z => e.clientX - q.left >= (z.x - L.b.rnd_vibe.x) * u && e.clientX - q.left < (z.x - L.b.rnd_vibe.x + z.w + 1) * u); if (j >= 0) change('vibe', STYLES[j][0]); } else { const w = L.b['rnd_' + r.k].w, l = r.of; if (x > w - 24) step(r.k, 1); else if (x > w - 126 && x < w - 101) step(r.k, -1); else if (x >= w - 101) step(r.k, say(opt, r.k) === l[l.length - 1] ? -9 : 1); } });   // (an arrow, or the word between them: the next, and round; its name does nothing)
  { const e = $('rndname'); e.addEventListener('change', typed); e.addEventListener('focus', () => e.select()); e.addEventListener('blur', typed);
    e.addEventListener('input', q => { if (q.isComposing) return; const v = bare(e.value); if (v !== e.value.toUpperCase()) { const a = Math.max(0, e.selectionStart - (e.value.length - v.length)); e.value = v; e.setSelectionRange(a, a); } });   // (only what a name can have)
    e.addEventListener('paste', q => { const c = q.clipboardData && uncode(q.clipboardData.getData('text')); if (c) { q.preventDefault(); friend(c); e.value = cur().name; } }); }   // (a friend's message, pasted here all the same)

  dlg.addEventListener('focusin', () => { draw(); }); dlg.addEventListener('focusout', () => draw());
  const under = e => { const id = e.target.id; if (!UI.by.mouse || !els[id]) return null; if (id === 'rnd_vibe') { const x = e.offsetX / u + L.b.rnd_vibe.x, y = e.offsetY / u + L.b.rnd_vibe.y, j = tiles().findIndex(z => x >= z.x && x < z.x + z.w && y >= z.y); return j < 0 ? null : 'tile' + j; } if (/^rnd_/.test(id)) { const x = e.offsetX / u, w = L.b[id].w; return id + (x > w - 24 ? '>' : x > w - 126 && x < w - 101 ? '<' : ''); } return id; };
  dlg.addEventListener('pointermove', e => { const h = under(e); if (h === hot) return; hot = h; draw(); }); dlg.addEventListener('pointerleave', () => { if (hot) { hot = null; draw(); } });
  UI.by.change(() => { if (!UI.by.mouse) hot = null; draw(); });
  dlg.addEventListener('pointerdown', e => { if (e.target.tagName === 'BUTTON') { down = e.target.id; draw(); } }); for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => { if (down) { down = null; draw(); } }, true);

  // ---- opened and closed
  const there = () => typeof view !== 'undefined' && !!view && !!view.previewView && !window.stuntsPicker && !window.stuntsBox && !window.stuntsEditor && !document.getElementById('setup');
  // (from the main menu too: over to the track menu, and the box opens there)
  const main = () => typeof ends !== 'undefined' && ends.at === 4 && !window.stuntsBox && !window.stuntsOptions && !document.getElementById('loading') && !document.getElementById('setup') && !document.querySelector('dialog[open]'); let coming = 0;
  const come = () => { if (performance.now() - coming < 4000) return; coming = performance.now(); K.menu(); };
  function open() {
    if (dlg.open || !there() || document.querySelector('dialog[open]')) return; const o = K.current(); if (!o.data) return;
    was = back || { name: o.name, data: o.data }; told = null; down = null; hot = null; UI.face(); fitBox(); dlg.showModal(); beside(true);
    // (the ones made before are still there, the last one looked at up again; the choices as last made here, not a code's)
    const q = sent && uncode(sent), had = !!sent; sent = '';
    // (out of the address: a reload would open it again)
    if (had) try { history.replaceState(null, '', location.pathname + location.search.replace(/([?&])track=[^&]*&?/, '$1').replace(/[?&]$/, '') + location.hash); } catch (_) {}
    if (q) friend(q); else if (cur()) { Object.assign(opt, cur().asked); up(); } else add(make(newSeed())); turn(0, q ? 'rnduse' : 'rndnew');
    if (q) tell(true, 'From a friend.'); else if (had) tell(false, 'That link is broken. Here is another.'); requestAnimationFrame(run);
  }
  // (back: the track that is on its way back; opened again meanwhile, it is still the one to go back to, not the random one the game yet shows)
  let back = null; const eq = (a, b) => a.name === b.name && !!a.data && a.data.every((v, i) => v === b.data[i]);
  async function close() { if (!dlg.open) return; dlg.close(); beside(false); view.asideAt = null; clearTimeout(wait); if (was) { const w = back = was; was = null; while (busy) await new Promise(q => setTimeout(q, 20)); if (!dlg.open && there()) await K.show(w.name, w.data); for (let i = 0; i < 150 && back === w && !dlg.open && !eq(K.current(), w); i++) await new Promise(q => setTimeout(q, 20)); if (back === w && !dlg.open) back = null; } }
  opener.el.addEventListener('click', () => { pads = {}; open(); });
  dlg.addEventListener('cancel', e => { e.preventDefault(); if (!doing) close(); }); addEventListener('resize', () => { if (!dlg.open) return;
    // (a phone's keyboard come up under the name: nothing moved about, only the name kept in sight)
    if (coarse.matches && innerWidth === lastW && focus() === 'rndname') return void $('rndname').scrollIntoView({ block: 'center' }); fitBox(); draw(); });
  // (beside it: dragged, the 3D track turns, as it does with the box shut; a click there closes the box, as in the other menus)
  let out = null; const turnIt = (e, b) => { const r = document.getElementById('screen').getBoundingClientRect(); view.pointer = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, t: performance.now(), b }; };
  dlg.addEventListener('pointerdown', e => { out = e.target === dlg ? [e.clientX, e.clientY, false] : null; if (out) { dlg.setPointerCapture(e.pointerId); turnIt(e, 1); } });
  dlg.addEventListener('pointermove', e => { if (!out || !e.buttons) return; if (Math.hypot(e.clientX - out[0], e.clientY - out[1]) > 6) out[2] = true; turnIt(e, 1); });
  for (const ev of ['pointerup', 'pointercancel']) dlg.addEventListener(ev, e => { if (out) turnIt(e, 0); });
  dlg.addEventListener('click', e => { const o = out; out = null; if (e.target === dlg && o && !o[2] && !doing) close(); });

  // ---- the keys: while it is up they are its own, and none reach the game
  function move(d) { const l = stops(), i = l.indexOf(focus()); $(l[(i + d + l.length) % l.length]).focus(); }
  // (up and down go from line to line: the name, the buttons under it and the last row are one each, entered at the one used most)
  const LINES = [['rndname'], ['rndprev', 'rndnew', 'rndnext'], FOOT];
  function line(d) { const l = [['rndtab' + page], ...ROWS[page].map(r => ['rnd_' + r.k]), ...LINES], i = l.findIndex(q => q.includes(focus())), n = l[(i + d + l.length) % l.length]; $(n.includes('rndnew') ? 'rndnew' : n[0]).focus(); }
  function across(d) { const id = focus(); if (/^rndtab/.test(id)) return turn(page ? 0 : 1); if (/^rnd_/.test(id)) return step(id.slice(4), d); for (const g of LINES) { const i = g.indexOf(id); if (i >= 0 && g.length > 1) return void $(g[(i + d + g.length) % g.length]).focus(); } }
  const swallow = new Set();
  addEventListener('keyup', e => { if (swallow.delete(e.code)) { e.stopImmediatePropagation(); if (!/^(INPUT|BUTTON)$/.test(e.target.tagName)) e.preventDefault(); } }, true);
  addEventListener('keydown', e => {
    const k = e.code; if (!dlg.open) { if (k !== 'KeyR' || e.repeat || e.ctrlKey || e.altKey || e.metaKey || typing() || !(there() || main()) || document.querySelector('dialog[open]')) return; swallow.add(k); e.stopImmediatePropagation(); e.preventDefault(); if (there()) open(); else come(); return; }
    e.stopImmediatePropagation(); swallow.add(k); if (e.isComposing) return; if (doing) { e.preventDefault(); return; } const ed = document.activeElement, mark = ed.tagName === 'INPUT', mod = e.shiftKey || e.ctrlKey || e.metaKey || e.altKey, no = () => e.preventDefault();
    if (k === 'Escape') { no(); if (!e.repeat) { if (mark && bare(ed.value) !== cur().name) { ed.value = cur().name; ed.select(); } else close(); } } else if (k === 'Tab') { no(); move(e.shiftKey ? -1 : 1); } else if (k === 'PageUp' || k === 'PageDown') { no(); if (!e.repeat) turn(page ? 0 : 1); }
    else if (/^Arrow(Up|Down)$/.test(k) && !mod) { no(); line(k === 'ArrowDown' ? 1 : -1); }
    else if (/^Arrow(Left|Right)$/.test(k) && !mod) { const d = k === 'ArrowRight' ? 1 : -1; if (mark && ed.value && !(d < 0 ? ed.selectionEnd === 0 : ed.selectionStart === ed.value.length || ed.selectionStart === 0 && ed.selectionEnd === ed.value.length)) return; no(); across(d); }
    else if (/Enter$/.test(k) && mark) { no(); if (!e.repeat) $('rnduse').focus(); } else if (/^(Enter|NumpadEnter|Space)$/.test(k) && e.repeat && !mark) no(); else if (k === 'KeyR' && !mark && !mod) { no(); if (!e.repeat) another(); }
  }, true);
  // ---- and a gamepad's: the d-pad or the stick, A, B to close, the shoulder buttons for the pages, X for another
  let pads = {}, going = null, held = 0;
  function padIn(now) {
    const gp = navigator.getGamepads ? [...navigator.getGamepads()].find(g => g && g.connected) : null; if (!gp) return; const P = UI.dev.PAD.menu, dp = K.dpad(gp), b = i => !!(gp.buttons[i] && gp.buttons[i].pressed), x = gp.axes[0] || 0, y = gp.axes[1] || 0;
    const q = { u: dp.u || y < -.6, d: dp.d || y > .6, l: dp.l || x < -.6, r: dp.r || x > .6, a: b(0), x: b(1) || b(9), n: b(P.KeyR), p: b(P.PageUp) || b(P.PageDown) }, hit = k => q[k] && pads[k] === false;
    if (!dlg.open) { going = null; if (hit('n') && !document.querySelector('dialog[open]')) { if (there()) { UI.by.keys(); open(); } else if (main()) come(); } pads = q; return; }
    if (doing) { pads = q; return; } if (hit('u')) line(-1); if (hit('d')) line(1); if (hit('l')) across(-1); if (hit('r')) across(1); if (hit('p')) turn(page ? 0 : 1); if (hit('n') && !doing) another();
    // (what leaves the box, as the button is let go: held on, it was a key for the game)
    if (hit('a') && !doing) { const id = focus(); if (/^(rnduse|rndx)$/.test(id)) going = id; else if (/^rnd_/.test(id)) step(id.slice(4), 1); else if (id === 'rndname') { cur().want = newSeed(); up(true); } else if (act[id]) act[id](); } if (hit('x')) going = 'rndx';
    if (going && !q.a && !q.x) { const g = going; going = null; act[g](); } pads = q;
  }
  const loop = now => { requestAnimationFrame(loop); const on = there(); if (coming && on && view.previewShown) { coming = 0; open(); } else if (coming && now - coming > 5000) coming = 0; if (dlg.open && !doing && (window.stuntsEditor || window.stuntsPicker)) { was = null; dlg.close(); beside(false); view.asideAt = null; clearTimeout(wait); } if (sent && !coming && main() && UI.ready()) come();
    opener.place(on && !document.querySelector('dialog[open]'), K.row); padIn(now); }; requestAnimationFrame(loop);
})();
