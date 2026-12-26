// The drawing kit: the look of the page's own menus, panels and signs, first made for the Effects menu (fx.js) after the
// game's own replay panel: grey stone, raised buttons with stepped corners, black displays with teal letters, yellow for
// the value chosen, a red box round what the keys are on; the letters are the game's own two alphabets.
//
// Everything is in dots of one size: draw in a small canvas, a pixel of it to a dot, at whole numbers, and show the canvas
// larger (sheet). In a canvas that has the screen's own pixels: setTransform(u, 0, 0, u, x, y) first, all three whole.
// A box b is { x, y, w, h }. A colour is '#rgb' or '#rrggbb' where a letter is drawn; elsewhere, any the canvas takes.
//
//   StuntsUI.COL                 the colours, by name
//   StuntsUI.ICON                the little pictures, rows of # and . ; add your own here
//   StuntsUI.ready()             whether the game has sent its letters yet; until then a text draws nothing, all else does
//   StuntsUI.wide(), .slim()     its alphabets (null before that): wide of its messages, for names; slim of its credits, for
//                                longer lines and buttons. Both: 8 dots high, 10 from line to line. Ask each time you draw
//   StuntsUI.long(s, f)          how many dots long s is in alphabet f
//   StuntsUI.lines(s, w, f)      s in lines of at most w dots, broken between words (a longer word: on a line of its own)
//   StuntsUI.dots(fits, min, max)  the dot size rule, for a menu: the largest size (in the page's px) that fits; see there
//   StuntsUI.whole(px)           the same for something small on the picture: that size, to the screen's nearest whole pixels
//   StuntsUI.sheet()             a painter with a canvas of its own (cv, to put in the page) and size(w, h, u), in dots, u px a dot
//   StuntsUI.painter(c)          a painter: the kit's shapes, drawn into the canvas context c:
//     box(x, y, w, h, col)               a filled box
//     round(x, y, w, h, col, r)          the same with stepped corners, r 0 to 4
//     panel(x, y, w, h)                  a raised slab of grey stone, to put things on (14 dots or more each way)
//     sunk(b, col)                       a plate let into it: title bars, lists (COL.plate)
//     display(b)                         a black display, for teal letters, 5 dots in from its left
//     title(b, s)                        a blue title bar, 13 high, stripes to both sides of its name
//     rule(x, y, w)                      a groove between two rows of a list, 2 high
//     button(x, y, w, h, green, down, r) a raised button without a word on it; down: pressed in
//     press(b, words, o)                 a button with its word (or a list of lines); o: { green, down, focus }
//     tab(b, name, icon, on)             a button with a picture over its word, on: green and pressed in; 28 high or more
//     toggle(x, y, on, o)                a sliding switch, 30 x 12; o: { amber: not at work yet, held: chosen, but off by itself (off, its
//                                        slot lit all the same), fixed: greyed, at: knob's place 0 to 1 }
//     arrow(x, y, d, col)                a triangle, 8 x 8, to the left (d -1) or the right (1), beside a choice
//     icon(name, x, y, col, shade)       a picture, its shadow a dot down and right when shade is given
//     faint(name, x, y, q)               a picture large and faint, q dots to each of its own, pressed into a plate
//     mark(b, col)                       a box's edge, a dot wide: red round the row the keys are on, yellow under the mouse
//     ring(b)                            the red box round a button, 2 dots wide, half of it outside
//     text(s, x, y, col, f, shade, align)  a line of text, y the letters' top, in alphabet f; shade: its shadow's colour, or
//                                        0; align: x is its 'left' (as it comes), 'center' or 'right'
//
// Loaded with the page and does nothing until asked: no canvas, no drawing. Uses hud and hudText (main.js) as it draws text.
'use strict';
const StuntsUI = (() => {
  const COL = { black: '#000', stone: '#828282', light: '#c8c8c8', dark: '#4c4c4c', plate: '#6a6a6a', focus: '#2c2c40', green: '#51a251', greenLight: '#82d882', greenDark: '#255c25',
    amber: '#b87c10', amberDark: '#6a4600', blue: '#0000aa', blueLight: '#5555ff', teal: '#00c4c4', tealDim: '#008484', red: '#f00000', yellow: '#ffff55', white: '#fff' };
  const { black: K, stone: ST, light: LT, dark: DK, green: G, greenLight: GL, greenDark: GD, white: WH } = COL;
  const ICON = {
    scene: ['.......#.......', '.#.....#.....#.', '..#.........#..', '.....#####.....', '....#######....', '....#######....', '###.#######.###', '....#######....', '....#######....', '.....#####.....', '..#.........#..', '.#.....#.....#.', '.......#.......'],
    looks: ['.....#####.....', '...##.....##...', '..#...###...#..', '.#...##..#...#.', '#....##..#....#', '#....#####....#', '.#...#####...#.', '..#...###...#..', '...##.....##...', '.....#####.....'],
    crash: ['......#........', '......##.......', '.....####......', '....#####..#...', '.#..######.##..', '.##.#########..', '.############..', '.#####..#####..', '.####....####..', '..###....###...', '...###..###....', '....######.....'],
    speed: ['....#######....', '..##...#...##..', '.#...........#.', '.#.#......##.#.', '#........##...#', '#.......##....#', '##....###....##', '#.....###.....#', '#......#......#', '.#...........#.', '..##.#####.##..'],
    sound: ['.....#########.', '.....#########.', '.....#.......#.', '.....#.......#.', '.....#.......#.', '.....#.......#.', '..####....####.', '.#####...#####.', '.####....####..', '..##......##...'],
    lock: ['..###..', '.#...#.', '.#...#.', '#######', '###.###', '###.###', '#######'],
    again: ['..###.#', '.#...##', '#...###', '#......', '#.....#', '.#...#.', '..###..'],
    warn: ['..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
    cross: ['##....##', '###..###', '.######.', '..####..', '..####..', '.######.', '###..###', '##....##'],
    on: ['.###.#...#', '#...###..#', '#...##.#.#', '#...##..##', '.###.#...#'], off: ['.##..###.###', '#..#.#...#..', '#..#.##..##.', '#..#.#...#..', '.##..#...#..'],
    // (the race's: the buttons of a touch screen, qol.js, and the race display, racehud.js; one with a state: one for each)
    menu: ['###########', '###########', '...........', '...........', '###########', '###########', '...........', '...........', '###########', '###########'],
    rewind: ['....#....#', '...##...##', '..###..###', '.####.####', '##########', '.####.####', '..###..###', '...##...##', '....#....#'],
    restart: ['...####.#..', '..#....##..', '.#....###..', '#..........', '#..........', '#.........#', '.#.......#.', '..#.....#..', '...#####...'],
    hd: ['#..#.###.', '#..#.#..#', '####.#..#', '#..#.#..#', '#..#.###.'],
    og: ['.##...###', '#..#.#...', '#..#.#.##', '#..#.#..#', '.##...###'],
    cam0: ['...#####...', '..#.....#..', '.#.......#.', '#.........#', '####.#.####', '#...###...#', '#....#....#', '.#...#...#.', '..#..#..#..', '...#####...'],
    cam1: ['#############', '......#......', '...#####.....', '..#.#...#####', '..#.#...#...#', '...#####.....', '....#..#.....', '..########...'],   // (high: the helicopter)
    cam2: ['..#######..', '.#.......#.', '#.........#', '###########', '#.##...##.#', '###########', '##.......##'],
    // the opponent's view: two cars, the one the camera follows filled in (you on the left, the opponent on the right)
    opp0: ['..##.....##..', '.####...#..#.', '######.#....#', '######.######', '.#..#...#..#.'],
    opp1: ['..##.....##..', '.#..#...####.', '#....#.######', '######.######', '.#..#...#..#.'],
    cam3: ['#.......#', '.#.....#.', '..#...#..', '#########', '#.......#', '#.......#', '#.......#', '#########', '.#.....#.'],
    ghost: ['...#####...', '..#######..', '.##..#..##.', '.##..#..##.', '.#########.', '.#########.', '.#########.', '.#########.', '.##.###.##.', '.#...#...#.'],
    glasses: ['#############', '##...###...##', '#.....#.....#', '#.....#.....#', '##...###...##', '.#####.#####.'],
    up: ['....#....', '...###...', '..#####..', '.###.###.', '###...###', '##.....##'], down: ['##.....##', '###...###', '.###.###.', '..#####..', '...###...', '....#....'],
  };

  // ---- the letters: hud's (main.js), sent by the game as it starts
  const ready = () => typeof hud !== 'undefined' && !!hud.def, wide = () => ready() ? hud.def : null, slim = () => ready() ? hud.slim || hud.def : null;
  const rgbs = {}, rgbOf = h => rgbs[h] || (rgbs[h] = [1, 3, 5].map(i => parseInt(h.length === 4 ? h[(i + 1) / 2].repeat(2) : h.slice(i, i + 2), 16)).join());
  // (the wide one's words set closer than its own eight dots apart: they read as one name)
  const GAP = 5, NONE = { fillRect() {} };   // (NONE: measured without drawing)
  const run = (g, f, s, x, y, rgb) => s ? Math.round(hudText(g, f, s, x, y, 1, 'left', 1, 0, rgb, false)) : 0;
  const known = new WeakMap();   // (each text's length, by alphabet: the same few come again and again)
  function long(s, f) {
    if (!f || !s) return 0;
    let m = known.get(f); if (!m || m.size > 500) known.set(f, m = new Map());   // (a clock's are new ones each time: not kept for ever)
    let w = m.get(s); if (w === undefined) m.set(s, w = f === slim() ? run(NONE, f, s, 0, 8, '0,0,0') : s.split(' ').reduce((w, q) => w + run(NONE, f, q, 0, 8, '0,0,0') + 2 + GAP, -2 - GAP));
    return w;
  }
  function lines(s, w, f) { const out = []; let l = ''; for (const word of s.split(' ')) { const t = l ? l + ' ' + word : word; if (l && long(t, f) > w) { out.push(l); l = word; } else l = t; } if (l) out.push(l); return out; }

  // ---- the size of a dot, in the page's px: a whole number of the screen's own pixels, so every letter is even; only on a
  // plain screen, below 2, in quarters: the step from 2 to 1 is too large a one.
  // fits(u): what you laid out for that size, or nothing when it is too large; back come [u, that], or null: none did
  function dots(fits, min = 1.25, max = 12) {
    const dpr = devicePixelRatio || 1, st = 1 / dpr;
    for (let u = Math.floor(max * dpr) / dpr; u >= min; u -= u > 2 || dpr > 1.5 ? st : 0.25) { u = Math.round(u / st * 4) / 4 * st; const got = fits(u); if (got) return [u, got]; }
    return null;
  }
  const whole = px => { const dpr = devicePixelRatio || 1; return Math.max(1, Math.round(px * dpr)) / dpr; };

  // ---- the grey stone, its grain by a fixed sum, not by chance: the same each time. (the last few sizes kept)
  const stones = new Map();
  function stone(w, h) {
    const k = w + 'x' + h; let s = stones.get(k); if (s) return s;
    s = document.createElement('canvas'); s.width = w; s.height = h; const g = s.getContext('2d');
    let n = 7; const rnd = () => (n = n * 16807 % 2147483647) / 2147483647;
    g.fillStyle = ST; g.fillRect(0, 0, w, h);
    for (let i = 0; i < w * h / 7; i++) { g.fillStyle = ['#8c8c8c', '#7a7a7a', '#868686', '#7e7e7e'][i & 3]; g.fillRect(Math.floor(rnd() * w), Math.floor(rnd() * h), i % 3 ? 2 : 1, i % 5 ? 1 : 2); }
    if (stones.size > 7) stones.delete(stones.keys().next().value);
    stones.set(k, s); return s;
  }

  const CUT = [[0], [1], [2, 1], [3, 1, 1], [5, 3, 2, 1, 1]];   // (the corners' steps, by r)
  function painter(c) {
    const box = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
    function round(x, y, w, h, col, r) {   // (a filled box, its corners cut in steps, as the game's buttons)
      const cut = CUT[r]; c.fillStyle = col;
      for (let i = 0; i < h; i++) { const e = cut[Math.min(i, h - 1 - i)] || 0; c.fillRect(x + e, y + i, w - 2 * e, 1); }
    }
    function panel(x, y, w, h) {
      round(x, y, w, h, K, 4); round(x + 1, y + 1, w - 2, h - 2, DK, 4); round(x + 1, y + 1, w - 3, h - 3, LT, 4); round(x + 2, y + 2, w - 4, h - 4, '#a4a4a4', 4); round(x + 3, y + 3, w - 5, h - 5, ST, 4);
      c.drawImage(stone(w, h), 5, 5, w - 10, h - 10, x + 5, y + 5, w - 10, h - 10);
    }
    const sunk = (b, col) => { box(b.x, b.y, b.w, b.h, LT); box(b.x, b.y, b.w - 1, b.h - 1, DK); box(b.x + 1, b.y + 1, b.w - 2, b.h - 2, col); };
    const display = b => { round(b.x, b.y, b.w, b.h, LT, 1); round(b.x, b.y, b.w - 1, b.h - 1, DK, 1); box(b.x + 1, b.y + 1, b.w - 2, b.h - 2, K); };
    const rule = (x, y, w) => { box(x, y, w, 1, '#525252'); box(x, y + 1, w, 1, '#7c7c7c'); };
    // a raised button: black round it, light from the top left; pressed: the light from below, and all a dot lower
    function button(x, y, w, h, green, down, r = 2) {
      const [a, l, d] = green ? [G, GL, GD] : [ST, LT, DK];
      round(x, y, w, h, K, r); round(x + 1, y + 1, w - 2, h - 2, down ? l : d, r - 1 || 1);
      round(x + 1, y + 1, w - 3, h - 3, down ? d : l, r - 1 || 1); round(x + 2, y + 2, w - 4, h - 4, a, 1);
    }
    function dotted(name, x, y, q, col) { c.fillStyle = col; ICON[name].forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] === '#') c.fillRect(x + i * q, y + j * q, q, q); }); }
    const icon = (name, x, y, col, shade) => { if (shade) dotted(name, x + 1, y + 1, 1, shade); dotted(name, x, y, 1, col); };
    const faint = (name, x, y, q) => { dotted(name, x + 1, y + 1, q, '#7e7e7e'); dotted(name, x, y, q, '#5c5c5c'); };
    const mark = (b, col = COL.red) => { box(b.x, b.y, b.w, 1, col); box(b.x, b.y + b.h - 1, b.w, 1, col); box(b.x, b.y, 1, b.h, col); box(b.x + b.w - 1, b.y, 1, b.h, col); };
    const ring = b => { mark({ x: b.x - 1, y: b.y - 1, w: b.w + 2, h: b.h + 2 }); mark(b); };
    const arrow = (x, y, d, col) => { for (let k = 0; k < 4; k++) box(d < 0 ? x + 6 - k * 2 : x + k * 2, y + k, 2, 8 - 2 * k, col); };
    function put(f, s, x, y, rgb) { if (f === slim()) run(c, f, s, x, y, rgb); else for (const q of s.split(' ')) x += run(c, f, q, x, y, rgb) + 2 + GAP; }
    function text(s, x, y, col, f, shade, align = 'left') {
      if (!f || !s) return; if (align !== 'left') { const w = long(s, f); x = align === 'center' ? x - w / 2 : x - w; } x = Math.round(x);
      if (shade) put(f, s, x + 1, y + 9, rgbOf(shade));
      put(f, s, x, y + 8, rgbOf(col));
    }
    function title(b, s) {
      const f = wide(), w = Math.floor((b.w - long(s, f)) / 2) - 14; sunk(b, COL.blue); text(s, b.x + b.w / 2, b.y + 3, WH, f, K, 'center');
      if (w > 3) for (const x of [b.x + 6, b.x + b.w - 6 - w]) for (const y of [4, 6, 8]) box(x, b.y + y, w, 1, COL.blueLight);
    }
    function press(b, words, o = {}) {
      const ls = [].concat(words), y = b.y + ((b.h - 9 * ls.length) >> 1) + 1 + (o.down ? 1 : 0); button(b.x, b.y, b.w, b.h, o.green, o.down);
      ls.forEach((q, j) => text(q, b.x + b.w / 2, y + j * 9, WH, slim(), o.green ? GD : K, 'center'));
      if (o.focus) ring(b);
    }
    function tab(b, name, ic, on) {
      const p = ICON[ic], f = on ? 1 : 0; button(b.x, b.y, b.w, b.h, on, on);
      icon(ic, b.x + ((b.w - p[0].length) >> 1), b.y + 4 + ((13 - p.length) >> 1) + f, WH, on ? GD : K);
      text(name, b.x + b.w / 2, b.y + b.h - 11 + f, WH, slim(), on ? GD : K, 'center');
    }
    // the switch: a slot with a knob in it, green with the knob to the right: on
    function toggle(x, y, on, { amber, held, fixed, at } = {}) {
      round(x, y, 30, 12, K, 2); round(x + 1, y + 1, 28, 10, on || held ? amber ? COL.amberDark : GD : '#222', 1); box(x + 2, y + 2, 26, 8, on || held ? amber ? COL.amber : G : '#3c3c3c');
      if (on) icon('on', x + 4, y + 4, WH); else icon('off', x + 15, y + 4, held ? WH : '#b4b4b4');
      const kx = x + 1 + Math.round((at == null ? on ? 1 : 0 : at) * 16);
      round(kx, y, 13, 12, K, 2); if (fixed) round(kx + 1, y + 1, 11, 10, COL.plate, 1); else { round(kx + 1, y + 1, 11, 10, DK, 1); round(kx + 1, y + 1, 10, 9, '#f4f4f4', 1); round(kx + 2, y + 2, 9, 8, '#b4b4b4', 0); }
      for (const i of [4, 6, 8]) box(kx + i, y + 4, 1, 4, fixed ? '#505050' : '#6c6c6c');
    }
    return { c, box, round, panel, sunk, display, title, rule, button, press, tab, toggle, arrow, icon, faint, mark, ring, text };
  }
  // (its place in the page set here: index.html centres every canvas over the whole of it)
  function sheet() {
    const cv = document.createElement('canvas'), p = painter(cv.getContext('2d'));
    cv.style.cssText = 'display: block; position: static; transform: none; image-rendering: pixelated; pointer-events: none';
    p.cv = cv; p.size = (w, h, u) => { cv.width = w; cv.height = h; cv.style.width = w * u + 'px'; cv.style.height = h * u + 'px'; };
    return p;
  }
  return { COL, ICON, ready, wide, slim, long, lines, dots, whole, painter, sheet };
})();
