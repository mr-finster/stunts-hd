// The race display (it was only words in the corners, hard to read over a pale wall): small plates in the picture's corners,
// drawn with the page's kit (ui.js) as the game's own instruments: grey stone round a black display, teal LED figures,
// yellow for what is chosen. The clock and the record bottom left, the speed, the revs and the gear bottom right, the
// track's name top right, the keys and what they are set to top left. main.js reads the numbers from the game's memory and
// hands them over (drawHud); here they are only drawn, each plate a small canvas of its own in #hud, which lies over the whole
// picture (one canvas that size was up to 18 million dots, nearly all see-through, laid over every picture and new at each figure).
//
// Drawn sparingly, it changes nearly every picture: each plate is painted once in a small canvas, a pixel to a dot, and laid
// down larger; the figures come from a strip painted once too, and only a figure that is another one now is laid down
// again, over the black of the old one (a clock's step is two of them, where each letter was some hundred little boxes).
// A dot is a whole number of the screen's own pixels, so nothing is uneven or smoothed. Nothing is read back or measured.
//
//   StuntsRace.race(hc, d)   in a race; d: { time, rec, mph, gear, gears, revs (0 to 1, or null), top (the share from which to
//                            change up), track, wrong, back (seconds rewound), keys: [[code, letter, name, value, a finger's word, picture]...], t, secs }
//   StuntsRace.menu(hc, d)   outside one: { keys, ver, grey, clear, room, race }
//   StuntsRace.hide(hc)      nothing
//   StuntsRace.dot(hc)       the dot's size, in the screen's pixels
//   StuntsRace.px()          the same in the page's px, for what the page itself puts over the picture (qol.js, perflog.js)
//   StuntsRace.press(code, down)   a key pressed by the mouse or a finger (qol.js, for its buttons)
//   StuntsRace.letGo()      whatever of them is held, let go of
//   StuntsRace.low           how high the plates at the bottom reach, in the page's px from the window's lower edge (qol.js: its driving buttons stand above)
'use strict';
const StuntsRace = (() => {
  const UI = StuntsUI, { COL, ICON } = UI, DIM = '#062a2a', TEAL = '#00dcdc', KEEP = 4000, FIRST = 8, FAINT = .35;   // (the keys' plate: bright for the race's first seconds, then so faint; bright again for so long when something changes)
  const R = { low: 0 };
  let at = '', q = 2, dpr = 1, W = 0, H = 0, m = 0, small = false, finger = false, plates = {}, until = 0, lastKeys = '', hot = null, down = null;

  // ---- the dot: two of a plain screen's pixels, more on a large one (about as large as the words here always were), at least 1.4 of the page's on a phone's fine one
  const dot = hc => { const p = devicePixelRatio || 1, h = hc.height; return Math.max(1, Math.round(h / 420), p > 1 ? Math.round(p * 1.4) : h >= 330 ? 2 : 1); };

  // ---- LED figures: seven strokes, the dark ones just seen, as on a dashboard. A strip of them, all the same width but : and .
  const LIT = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g', ' ': '' };
  function strip(w, h, s) {
    const p = UI.sheet(), all = '0123456789- ', n = all.length; p.size(n * (w + 2) + 8, h, 1); p.box(0, 0, p.cv.width, h, COL.black);
    const mid = (h - s) >> 1, seg = { a: [1, 0, w - 2, s], g: [1, mid, w - 2, s], d: [1, h - s, w - 2, s], f: [0, 1, s, mid], b: [w - s, 1, s, mid], e: [0, mid + s - 1, s, h - mid - s], c: [w - s, mid + s - 1, s, h - mid - s] };
    [...all].forEach((ch, i) => { const x = i * (w + 2); for (const on of [0, 1]) for (const k in seg) if (LIT[ch].includes(k) === !!on) { const [a, b, c, d] = seg[k]; p.box(x + a, b, c, d, on ? TEAL : DIM); } });
    const x = n * (w + 2); for (const y of [Math.round(h * .27), Math.round(h * .62)]) p.box(x + 1, y, 2, 2, TEAL);
    p.box(x + 5, h - 2, 2, 2, TEAL);
    const place = {}; [...all].forEach((ch, i) => place[ch] = [i * (w + 2), w + 2]); place[':'] = [x, 4]; place['.'] = [x + 4, 4];
    return { cv: p.cv, h, place, long: str => [...str].reduce((a, ch) => a + place[ch][1], -2) };
  }
  let CLOCK = null, SPEED = null;

  // ---- a plate: painted when its key changes, laid down at a corner
  function plate(hc, name, key, w, h, x, y, paint) {
    const old = plates[name]; if (old && old.key === key) return;
    if (!w) { old.cv.remove(); delete plates[name]; return; }
    const p = UI.sheet(), cv = hc.appendChild(old ? old.cv : document.createElement('canvas')), c = cv.getContext('2d'); p.size(w, h, 1); paint(p);
    cv.width = w * q + 4; cv.height = h * q + 4; cv.style.cssText = `left: 0; top: 0; transform-origin: 0 0; transform: scale(${1 / dpr}) translate(${x - 2}px, ${y - 2}px); image-rendering: auto; z-index: 2`;   // (by a transform: a place and a size are rounded to the page's own px, two of the screen's dots)
    c.imageSmoothingEnabled = false; c.setTransform(1, 0, 0, 1, 2 - x, 2 - y); c.drawImage(p.cv, 0, 0, w, h, x, y, w * q, h * q);   // (drawn in the whole picture's dots; two empty ones round it, so its edges look the same where it is drawn smaller, 3D side by side)
    plates[name] = { key, x, y, w, h, cv, c, now: {} };
  }
  const away = name => plates[name] && plate(null, name, null, 0);
  // figures in a plate, x, y in its dots: only those that changed
  function figures(name, id, led, str, x, y) {
    const P = plates[name], c = P.c, was = P.now[id] || ''; if (was === str) return; P.now[id] = str; let X = P.x + x * q; const Y = P.y + y * q;
    for (let i = 0; i < str.length; i++) { const [sx, w] = led.place[str[i]]; if (was[i] !== str[i] || was.length !== str.length) c.drawImage(led.cv, sx, 0, w, led.h, X, Y, w * q, led.h * q); X += w * q; }
  }
  const frame = (p, w, h) => { p.button(0, 0, w, h); p.display({ x: 3, y: 3, w: w - 6, h: h - 6 }); };   // (stone, as a raised button, thin enough for a small plate, and its display)

  // ---- the keys: a line each, the key as a little button, its name, what it is set to
  const line = (k, f, s) => s + 3 + UI.long(k[2], f) + (k[3] ? 7 + UI.long(k[3], f) : 0);
  function keys(hc, list, x, y, live = true, race = false) {   // (not live: seen, but nothing to press)
    const f = UI.slim();
    if (finger) {   // (a finger's: buttons with a picture and a word, as the menu's pages; a race has its own in the page, qol.js)
      const h = Math.max(31, Math.ceil(42 * dpr / q)), ws = list.map(k => Math.max(h, UI.long(k[4], f) + 10)), w = ws.reduce((a, b) => a + b + 6, -6);
      plate(hc, 'keys', JSON.stringify([list, down, x, y]), w, h, x, y, p => { let X = 0; list.forEach((k, i) => { face(p, X, ws[i], h, k[5], k[4], k[3] === 'On', down === k[0]); X += ws[i] + 6; }); });
      let X = 0; hits(list.map((k, i) => { const b = [x + X * q, y, ws[i] * q, h * q, k]; X += ws[i] + 6; return b; })); return;
    }
    // (the sign of the key, or of the pad's button when you play with one; what a pad has no button for is left out)
    list = list.map(k => Object.assign(k.slice(), { s: UI.dev.sign(k[0], k[1], race) })).filter(k => k.s); if (!list.length) { away('keys'); hits([]); return; }
    const sw = Math.max(...list.map(k => k.s.w)), w = Math.max(...list.map(k => line(k, f, sw))) + 14, h = list.length * 13 + 9;
    plate(hc, 'keys', JSON.stringify([list, hot, down, x, y, UI.dev.sig, race]), w, h, x, y, p => {
      frame(p, w, h);
      list.forEach((k, i) => {
        const Y = 5 + i * 13, me = hot === k[0], dn = down === k[0]; if (me) p.box(4, Y - 1, w - 8, 13, COL.focus);
        UI.dev.draw(p, k.s, 6 + ((sw - k.s.w) >> 1), Y, me, dn);
        p.text(k[2], 9 + sw, Y + 2, COL.teal, f); if (k[3]) p.text(k[3], w - 7, Y + 2, COL.yellow, f, 0, 'right');
      });
    });
    hits(!live ? [] : list.map((k, i) => [x + 4 * q, y + (4 + i * 13) * q, (w - 8) * q, 13 * q, k]));
  }
  // a finger's button: a picture over a word (or either alone), on: green; pressed in while held. Also for qol.js
  function face(p, x, w, h, icon, word, on, dn) {
    const i = icon && ICON[icon], f = dn ? 1 : 0, sh = on ? COL.greenDark : COL.black, th = word ? 10 : 0; p.button(x, 0, w, h, on, dn);
    if (i) p.icon(icon, x + ((w - i[0].length) >> 1), ((h - th - i.length) >> 1) + f, COL.white, sh);
    if (word) p.text(word, x + w / 2 - 1, (i ? h - 13 : (h - 7) >> 1) + f, COL.white, UI.slim(), sh, 'center');
  }
  R.face = face;

  // ---- what a mouse or a finger can press: see-through elements over the keys' lines, set up again only when those change
  let box = null, boxAt = '', finger1 = 0, where = null;
  const letGo = R.letGo = really => { const d = down; down = null; if (d) R.press(d, false, !!really); };
  function hits(list) {
    const k = JSON.stringify(list) + W + '|' + H; if (k === boxAt) return; boxAt = k;
    if (!box) {
      if (!list.length) return;
      box = document.createElement('div'); box.id = 'hudkeys'; box.style.cssText = 'position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); pointer-events: none; z-index: 3; touch-action: none; user-select: none; -webkit-user-select: none';
      const of = e => e.target.closest('[data-code]'), code = e => { const b = of(e); return b && b.dataset.code; };
      box.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); const b = of(e); if (down || e.button || !b) return; down = b.dataset.code; finger1 = e.pointerId; where = b.getBoundingClientRect(); R.press(down, true); });   // (not the game's mouse: main.js listens on the window)
      // (let go of: listened for on the window, as the line pressed may be gone by then, set up anew with what the press changed)
      for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, e => { if (!down || e.pointerId !== finger1) return; e.stopPropagation(); const r = where; letGo(ev === 'pointerup' && e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom); }, true);   // (slid off it: nothing)
      box.addEventListener('pointermove', e => { e.stopPropagation(); if (e.pointerType === 'mouse') { hot = code(e); wake(); } });
      box.addEventListener('pointerout', () => { hot = null; });
      box.addEventListener('contextmenu', e => e.preventDefault());
      document.body.appendChild(box);
    }
    box.textContent = ''; box.style.display = list.length ? '' : 'none'; if (!list.length) { hot = null; letGo(); return; }
    box.style.width = W / dpr + 'px'; box.style.height = H / dpr + 'px';
    const half = window.stuntsStereo === 2 && typeof OG_MODE !== 'undefined' && !OG_MODE && plates.time ? .5 : 1;   // (3D side by side: over the left half's)
    for (const [x, y, w, h, k] of list) {
      const e = document.createElement('div'); e.dataset.code = k[0]; e.setAttribute('role', 'button'); e.setAttribute('aria-label', k[2] + (k[3] ? ': ' + k[3] : ''));
      e.style.cssText = `position: absolute; pointer-events: auto; cursor: pointer; left: ${x / dpr * half}px; top: ${y / dpr}px; width: ${w / dpr * half}px; height: ${h / dpr}px`; box.appendChild(e);
    }
  }
  // the key itself, through the page's key handler. The Effects menu by its own button: E is no key of the game's, and it opens
  // as the finger lifts, so that the lifting isn't a press beside the menu
  R.press = (code, dn, really = true) => {
    if (code === 'KeyE') { const b = !dn && really && document.getElementById('fxbtn'); if (b) b.click(); return; }
    key({ code, key: code === 'Escape' ? code : code.replace(/^Key/, '').toLowerCase(), repeat: false, preventDefault() {} }, dn);
  };
  // the mouse moved in a race: the keys' plate and an arrow for a few seconds, to click them (the page has no arrow else: the
  // game draws its own, and none while driving)
  const wake = () => { until = Math.max(until, performance.now() + KEEP * .75); };
  let mx = -1, my = -1; addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || Math.abs(e.clientX - mx) + Math.abs(e.clientY - my) < 4) return; if (mx >= 0) wake(); mx = e.clientX; my = e.clientY; }, true);
  R.cool = () => { hot = null; until = 0; };   // (a pad is played with: nothing is under a mouse)
  const pointer = on => { StuntsArrow.race = on; };   // (arrow.js draws it)

  function start(hc, kind, d) {   // the picture's size, the dot's, a finger or not: another one, all of it afresh
    const T = window.qolTouch, f = !!(T && T.used()), k = [kind, hc.width, hc.height, devicePixelRatio, f, T && T.top].join();
    if (k === at && hud.drawn) return; at = k;
    hc.hidden = false; dpr = devicePixelRatio || 1; W = hc.width; H = hc.height; q = dot(hc); m = Math.round(H * (f ? .03 : .032)); finger = f; small = f && H / dpr < 560 || H / q < 215; plates = {}; boxAt = '';
    hud.drawn = null; hc.textContent = '';   // (drawn: null, or the same numbers would leave it empty, as while the row along a phone's top took its place at the start)
    CLOCK = CLOCK || strip(8, 13, 2); SPEED = SPEED || strip(10, 17, 3);
  }

  const speedW = (d, sl) => CLOCK.long('888') + UI.long('mph', sl) + 25 + Math.max(1, d.gears | 0) * 9;   // (the speed's plate, the low one)
  R.race = (hc, d) => {
    const ks = JSON.stringify(d.keys) + UI.dev.sig; if (ks !== lastKeys) { if (lastKeys) until = d.t + KEEP; lastKeys = ks; }
    const mouse = until > d.t, up = mouse || d.secs < FIRST || !!down, lit = d.t % 800 < 500, T = window.qolTouch;
    start(hc, 'race'); const sig = [d.time, d.rec, d.mph, d.gear, d.gears, d.revs == null ? '' : Math.ceil(d.revs * 24), d.top, d.track, d.wrong && lit, d.wrong, d.back, ks, up, mouse, hot, down].join('|');
    if (hud.drawn === sig) return; hud.drawn = sig;   // (the same picture: most of them, on a fast screen)
    const sl = UI.slim(), wd = UI.wide(), low = H - m;
    // (a finger's buttons stand along the top, in the page: what is up there goes below them where they lie over the picture)
    const over = finger && T.top ? Math.round((T.top - (innerHeight - H / dpr) / 2) * dpr) : 0, top = Math.max(m, over > 0 ? over + 3 * q : 0);
    // the clock, the record under it (on a phone beside it: the driving buttons stand just above), and the seconds rewound
    const tl = CLOCK.long(d.time), rl = UI.long('Record', sl), best = UI.long(d.rec, sl), sg = d.back && !finger && !small && UI.dev.kind === 'pad' ? UI.dev.sign('KeyQ', '', true) : null, sw1 = sg ? sg.w + 3 : 0, rw = d.back ? (finger || small || sg ? '' : '(Q) ') + 'Rewound' : '', rb = d.back + ' s', wl = rw ? sw1 + UI.long(rw, sl) + 6 + UI.long(rb, sl) : 0;   // (sg: the button of a pad that does it)
    // (on a phone upright there is no room beside the speed for both of them: the seconds rewound then, not the record)
    const ex = rw ? UI.long('Rewound', sl) + 13 : 0, tight = small && rw && tl + 27 + Math.max(rl, best) + ex > (W - 2 * m) / q - speedW(d, sl) - 4;
    { const w = small ? tl + (tight ? 14 : 27 + Math.max(rl, best)) + ex : Math.max(tl, rl + 8 + best, wl) + 16, h = small ? 27 : sg ? 52 : rw ? 50 : 39, x = w - 8, r1 = sg ? 39 : 38;
      plate(hc, 'time', [tl, d.rec, rw, rb, w, tight, sg && sg.t].join(), w, h, m, low - h * q, p => {
        frame(p, w, h);
        if (small) for (const [X, a, b, col] of [...(tight ? [] : [[tl + 19, 'Record', d.rec, COL.teal]]), ...(rw ? [[w - ex + 5, rw, rb, COL.yellow]] : [])]) { p.box(X - 6, 6, 1, h - 12, DIM); p.text(a, X, 5, col, sl); p.text(b, X, 14, COL.yellow, sl); }
        else { p.text('Record', 8, 25, COL.teal, sl); p.text(d.rec, x, 25, COL.yellow, sl, 0, 'right'); if (rw) { p.box(7, 35, w - 14, 1, DIM); if (sg) UI.dev.draw(p, sg, 7, 37, false, false); p.text(rw, 8 + sw1, r1, COL.yellow, sl); p.text(rb, x, r1, COL.yellow, sl, 0, 'right'); } }
      });
      figures('time', 't', CLOCK, d.time, small ? 8 : ((w - tl) >> 1), 7); }
    // the speed, the revs as a row of lights (red from where the game's own automatic gearbox would change up), the gears, the one in lit
    const SP = small ? CLOCK : SPEED, sw = SP.long('888'), mp = UI.long('mph', sl), gn = Math.max(1, d.gears | 0), revs = d.revs != null;
    { const gw = 9, gl = gn * gw, N = Math.ceil((Math.max(sw + mp + 20, UI.long('Gear', sl) + gl + 21) - 15) / 4), w = small ? speedW(d, sl) : N * 4 + 15, h = small ? 27 : revs ? 48 : 40, red = Math.floor(N * d.top), x = W - m - w * q, gx = w - 7 - gl, gy = small ? 9 : h - 16;
      plate(hc, 'speed', [gn, revs, red].join(), w, h, x, low - h * q, p => {
        frame(p, w, h); p.text('mph', small ? sw + 10 : sw + 12, small ? 11 : 15, COL.teal, sl); if (!small) p.text('Gear', 7, gy + 1, COL.teal, sl); else p.box(gx - 4, 6, 1, h - 12, DIM);
        for (let i = 1; i <= gn; i++) p.text('' + i, gx + (i - .5) * gw - 1, gy + 1, COL.tealDim, sl, 0, 'center');
      });
      figures('speed', 'v', SP, String(Math.min(999, d.mph)).padStart(3), 8, 7);
      const P = plates.speed, now = P.now, c = P.c;
      if (now.g !== d.gear) {   // (the gear left, dark again; the one now in, on green)
        for (const [g, on] of [[now.g, 0], [d.gear, 1]]) if (g >= 1 && g <= gn) { const s = gearOf(g, on, gw); c.drawImage(s, 0, 0, gw, 10, P.x + (gx + (g - 1) * gw) * q, P.y + gy * q, gw * q, 10 * q); }
        now.g = d.gear;
      }
      if (revs && !small) {
        const n = Math.max(0, Math.min(N, Math.ceil(d.revs * N))), s = 8, o = now.r === undefined ? null : now.r; now.r = n;
        for (let i = o == null ? 0 : Math.min(o, n); i < (o == null ? N : Math.max(o, n)); i++) { c.fillStyle = i < n ? i >= red ? COL.red : i >= red - 3 ? COL.yellow : COL.green : '#1c1c1c'; c.fillRect(P.x + (s + i * 4) * q, P.y + 27 * q, 3 * q, 3 * q); }
      } }
    // the track's name, a small title bar
    if (d.track) { const w = Math.max(34, UI.long(d.track, wd) + 18); plate(hc, 'track', d.track + top, w, 17, W - m - w * q, top, p => { p.button(0, 0, w, 17); p.sunk({ x: 2, y: 2, w: w - 4, h: 13 }, COL.blue); p.text(d.track, w / 2, 5, COL.white, wd, COL.black, 'center'); }); } else away('track');
    // the wrong way: a sign at the top in the middle, over the sky and not the road, its letters lit and dark
    if (d.wrong) {
      // (its letters twice as large, but not in a small window, where it would lie over the keys and the track's name)
      const z = !finger && W / q < 380 ? 1 : 2, l = UI.long('Wrong way', wd), w = z * l + 24, h = z * 8 + 14, x = (W - w * q) >> 1, y = Math.max(d.track && (W + w * q) / 2 > W - m - (UI.long(d.track, wd) + 22) * q ? top + 19 * q : top, Math.round(H * .1));   // (on a phone upright below the track's name)
      plate(hc, 'wrong', 'w' + lit, w, h, x, y, p => { frame(p, w, h); if (lit) p.mark({ x: 4, y: 4, w: w - 8, h: h - 8 }); p.c.setTransform(z, 0, 0, z, 0, 0); p.text('Wrong way', w / 2 / z - l / 2, z === 2 ? 4 : 7, lit ? '#ff3030' : '#500000', wd); });
    } else away('wrong');
    // the keys, bright for the race's first seconds and when one of them changes something or the mouse moves, faint in between (a finger's: in the page)
    pointer(mouse && !finger);
    if (!finger) { keys(hc, d.keys, m, top, up && !(drivingNow() && !window.stuntsPaused && mem[(StuntsCode.DSEG << 4) + StuntsCode.SYM.byte_3B8F2]), true);   // (a race driven with the mouse: its buttons are the gas and the brake there too)
      const e = plates.keys.cv.style; e.transition = up ? 'opacity .12s' : 'opacity .8s'; e.opacity = up ? 1 : FAINT; } else { away('keys'); hits([]); }
    R.low = (m + Math.max(plates.time.h, plates.speed.h) * q) / dpr;
  };
  const gears = {};
  function gearOf(g, on, w) { const k = g + '|' + on; if (gears[k] && UI.ready()) return gears[k]; const p = UI.sheet(); p.size(w, 10, 1); p.box(0, 0, w, 10, COL.black); if (on) p.round(0, 0, w, 10, COL.green, 1); p.text('' + g, w / 2 - 1, 1, on ? COL.white : COL.tealDim, UI.slim(), on ? COL.greenDark : 0, 'center'); return gears[k] = p.cv; }

  R.menu = (hc, d) => {   // (the version bottom left, as words: nothing there but the menus; grey: over the score screens' panel, white, and past the panel's edge, clear; too long to end before the first button, room: above the buttons)
    start(hc, 'menu'); const sl = UI.slim(); hud.drawn = 'menu'; pointer(false); lastKeys = '';
    if (d.keys.length) keys(hc, d.keys, m, m, true, !!d.race); else { away('keys'); hits([]); }
    // (an upright screen: in the black under the picture. On it the letters are large against the art, and ran into a sign's grey post)
    const below = innerWidth < innerHeight * .8 && (innerHeight * dpr - H) / 2 >= 10 * q + 2 * m, grey = d.grey && !below;
    const w = UI.long(d.ver, sl) + 2, x = below ? m : Math.max(m, d.clear | 0); if (d.ver) plate(hc, 'ver', [d.ver, grey, d.clear, d.room, below].join(), w, 10, x, below ? H + m : grey && x + w * q > d.room ? Math.round(H * .86) - 10 * q : H - m - 10 * q, p => p.text(d.ver, 0, 0, COL.white, sl, COL.black));   // (white on every screen: on the grey ones it has to be)
  };
  R.hide = hc => { if (!hc.hidden) hc.hidden = true; hud.drawn = null; pointer(false); hits([]); };
  R.dot = dot; R.px = () => { const p = devicePixelRatio || 1; return dot({ height: document.getElementById('screen').getBoundingClientRect().height * p }) / p; };
  return R;
})();
