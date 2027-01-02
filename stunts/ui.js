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
//   StuntsUI.long(s, f)          how many dots long s is in alphabet f; inked(s): the first dot the slim one draws of it, and the one past the last
//   StuntsUI.lines(s, w, f)      s in lines of at most w dots, broken between words (a longer word: on a line of its own)
//   StuntsUI.dots(fits, min, max)  the dot size rule, for a menu: the largest size (in the page's px) that fits; see there
//   StuntsUI.whole(px)           the same for something small on the picture: that size, to the screen's nearest whole pixels
//   StuntsUI.sheet()             a painter with a canvas of its own (cv, to put in the page) and size(w, h, u), in dots, u px a dot
//   StuntsUI.opener(id, word, icon, tip, code, full)  a small button that opens one of the page's menus, at the top right of the picture: { el, place(on,
//                                row) }: on: whether it is there now; row: all that stand there side by side, left to right, itself too (left out: alone).
//                                one with no word is its picture alone; away(): true while another of the row is not there.
//                                full: its whole name, where the word is a short one. Call place each frame; it draws only when something changed
//   StuntsUI.button(word, o)     a button of the page's own, painting itself: raised, pressed in, yellow under the mouse, red with the keys on it;
//                                o: { id, icon, green, tip, code, full }: { el, need: its least width in dots, at(w, h, u, x, y): so many dots large, u px a
//                                dot, at x, y in dots of what it stands in (left out: placed by its own style; narrower than it needs: its picture
//                                alone); say(word): another word }
//   StuntsUI.by                  what is in use: { mouse: true while it is the mouse, false for the keys, a pad, a finger; keys(): a pad or a wheel says it is; change(f): f
//                                called when it is another one now }. One mark at a time, in every menu: yellow under the mouse, or red where the keys are
//   StuntsUI.inlay(id)           a piece laid over the game's own picture, in its dots and letters, with buttons in it (the track editor's tabs)
//   StuntsUI.option(id, word, tip, order, click)  a word in the Options screen's second box, under the game's own: { el, place(on) }: call place each frame
//   StuntsUI.sign()              a small framed black display with lines of text, for a message: { el, show(lines, u, w), w, h }: a line is a string (teal), or a
//                                list of [string, colour, x] one after the other or from x on; its size in dots after; only a line that changed is drawn again
//   StuntsUI.plain(s)            s in the letters the alphabets have
//   StuntsUI.face()              the slim alphabet as a font for the page's real text boxes: its name for font-family, to be shown at
//                                8 dots (font-size) on lines of 10; '' before the letters are there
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
//     mark(b, col)                       a box's edge, a dot wide: red round the row the keys are on (under the mouse: hover(b, 1))
//     ring(b, r)                         the red line round a button, 2 dots wide, half of it outside; hover(b, r): the yellow one under the mouse, a dot
//                                        wide. Both follow its cut corners, r: 2 a button's, 1 a black box's, 0 square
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
    out: ['.....###.....', '....#####....', '...#######...', '..#########..', '.....###.....', '.....###.....', '.....###.....', '.............', '##.........##', '##.........##', '#############', '#############'],
    in: ['.....###.....', '.....###.....', '.....###.....', '..#########..', '...#######...', '....#####....', '.....###.....', '.............', '##.........##', '##.........##', '#############', '#############'],
    swap: ['...#....###..', '..###...###..', '.#####..###..', '..###...###..', '..###...###..', '..###..#####.', '..###...###..', '..###....#...'],
    wheel: ['...#####...', '.##.....##.', '.#.......#.', '#.........#', '#...###...#', '#####.#####', '#...###...#', '#....#....#', '.#...#...#.', '.##..#..##.', '...#####...'],
    tick: ['......##', '.....###', '....###.', '##.###..', '######..', '.####...', '..##....'],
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
    less: ['...#.......', '..##.......', '.##########', '###########', '.##########', '..##.......', '...#.......'],   // (a letter taken away)
    keys: ['###############', '#.............#', '#.#.#.#.#.#.#.#', '#.............#', '#.#.#.#.#.#.#.#', '#.............#', '#.#.#######.#.#', '#.............#', '###############'],
    bin: ['....###....', '###########', '...........', '.#########.', '.#.#.#.#.#.', '.#.#.#.#.#.', '.#.#.#.#.#.', '.#.#.#.#.#.', '.#.#.#.#.#.', '.#########.'],   // (throw it away)
    files: ['###########.', '#..#####.##.', '#..#####.###', '#..#####..##', '#.........##', '#.........##', '#.#######.##', '#.#.....#.##', '#.#######.##', '#.#.....#.##', '############'],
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
  // (the dots a slim word really fills, from where it is put: its first and the one past its last; long is where the next letter would stand, and a little short)
  const seen = new Map(); function inked(s) {
    const f = slim(); if (!f || !s) return [0, 0]; let q = seen.get(s); if (q) return q; let a = 1e9, b = -1e9; run({ fillRect(x, y, w) { a = Math.min(a, x); b = Math.max(b, x + w); } }, f, s, 0, 8, '0,0,0'); q = b > a ? [a, b] : [0, long(s, f)]; seen.set(s, q); return q;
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
    // (what lies between two of round's shapes, the outer one o dots out from b, its corners cut by r, the inner one n dots further in, cut by s: a
    // line that goes round a button's stepped corners with it)
    function band(b, o, r, n, s, col) {
      const x = b.x - o, y = b.y - o, w = b.w + 2 * o, h = b.h + 2 * o, C = CUT[r], D = CUT[s]; c.fillStyle = col;
      for (let i = 0; i < h; i++) {
        const e = C[Math.min(i, h - 1 - i)] || 0, k = Math.min(i - n, h - 1 - n - i); if (k < 0) { c.fillRect(x + e, y + i, w - 2 * e, 1); continue; }
        const q = n + (D[k] || 0); if (q > e) { c.fillRect(x + e, y + i, q - e, 1); c.fillRect(x + w - q, y + i, q - e, 1); }
      }
    }
    // (r: how the thing's own corners are cut: 2 a button, 1 a black box, 0 square)
    const ring = (b, r = 2, col = COL.red) => band(b, 1, r + 1, 2, Math.max(0, r - 1), col), hover = (b, r = 2, col = COL.yellow) => r === 2 ? band(b, -1, 1, 1, 1, col) : band(b, 0, r, 1, 0, col);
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
    return { c, box, round, panel, sunk, display, title, rule, button, press, tab, toggle, arrow, icon, faint, mark, band, ring, hover, text };
  }
  // (its place in the page set here: index.html centres every canvas over the whole of it)
  function sheet() {
    const cv = document.createElement('canvas'), p = painter(cv.getContext('2d'));
    cv.style.cssText = 'display: block; position: static; transform: none; image-rendering: pixelated; pointer-events: none';
    p.cv = cv; p.size = (w, h, u) => { cv.width = w; cv.height = h; cv.style.width = w * u + 'px'; cv.style.height = h * u + 'px'; };
    return p;
  }

  // ---- the mouse, or the keys (a pad, a finger): the one used last. (a mouse that only lies there is told of too, when what is under it changes: not a move)
  const by = { mouse: false, keys() { use(false); }, change(f) { told.push(f); } }, told = []; let mx = -1, my = -1;
  function use(m) { if (by.mouse !== m) { by.mouse = m; for (const f of told) f(); } }
  addEventListener('pointermove', e => { if (e.pointerType === 'touch' || e.clientX === mx && e.clientY === my) return; mx = e.clientX; my = e.clientY; use(true); }, true);
  addEventListener('pointerdown', e => use(e.pointerType !== 'touch'), true); addEventListener('keydown', () => use(false), true);

  // ---- what you play with, the one used last: 'keys' or 'pad'. Of a pad its make too, for the signs on its buttons: they are named by
  // what is printed on them. (A mouse, or a tap on the screen, changes nothing: a Steam Deck has both beside its buttons)
  // PAD: which of a pad's buttons does what a key does, in a race, in the menus, in the track editor and on its keyboard for a name (numbers of the standard mapping; two: either).
  // qol.js, pollPad, presses the keys by it, and the list of the controls is made from it (controls.js): changed here, it is changed in both
  const host = window.stuntsHost, PAD = { race: { ArrowUp: [7, 0], ArrowDown: [6, 1], ArrowLeft: 14, ArrowRight: 15, Space: 5, Enter: 4, KeyC: 2, KeyQ: 3, KeyR: 8, Escape: 9, KeyE: 11, KeyG: 10, KeyH: 12, KeyD: 13 },
    menu: { ArrowUp: 12, ArrowDown: 13, ArrowLeft: 14, ArrowRight: 15, Enter: [0, 9], Escape: 1, KeyI: 3, KeyR: 2, KeyC: 2, KeyH: 8, KeyE: 11, PageUp: 4, PageDown: 5, DriveOn: 1 }, ed: { Space: 2, NumpadSubtract: 4, NumpadAdd: 5, Terrain: 3, KeyC: 9, Escape: 1 },
    type: { Backspace: 2, Tab: 3, Enter: 9, Escape: 1 } };   // (PageUp, PageDown: the pages of the page's own menus. DriveOn: from the replay back to the race. Terrain: the editor's other tab, no key of its own; its Escape: to its Done, worker.js; Tab: puts the keyboard for a name away, and back)
  const NAMES = { xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'view', 'menu', 'LS', 'RS', 'du', 'dd', 'dl', 'dr'], deck: ['A', 'B', 'X', 'Y', 'L1', 'R1', 'L2', 'R2', 'view', 'menu', 'L3', 'R3', 'du', 'dd', 'dl', 'dr'],
    ps: ['pcross', 'pround', 'psquare', 'ptri', 'L1', 'R1', 'L2', 'R2', 'view', 'menu', 'L3', 'R3', 'du', 'dd', 'dl', 'dr'], nintendo: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', 'minus', 'plus', 'LS', 'RS', 'du', 'dd', 'dl', 'dr'] };
  const MARK = {   // (the marks that are no letters, and their colours)
    pcross: ['#.....#', '.#...#.', '..#.#..', '...#...', '..#.#..', '.#...#.', '#.....#'], pround: ['..###..', '.#...#.', '#.....#', '#.....#', '#.....#', '.#...#.', '..###..'],
    psquare: ['#######', '#.....#', '#.....#', '#.....#', '#.....#', '#.....#', '#######'], ptri: ['...#...', '..#.#..', '..#.#..', '.#...#.', '.#...#.', '#.....#', '#######'],
    view: ['#####..', '#...#..', '#.#####', '#.#...#', '###...#', '..#...#', '..#####'], menu: ['#######', '.......', '.......', '#######', '.......', '.......', '#######'], minus: ['.......', '.......', '.......', '#######', '.......', '.......', '.......'], plus: ['...#...', '...#...', '...#...', '#######', '...#...', '...#...', '...#...'],
    up: ['.......', '...#...', '..###..', '.#####.', '...#...', '...#...', '...#...'], down: ['.......', '...#...', '...#...', '...#...', '.#####.', '..###..', '...#...'], left: ['.......', '...#...', '..##...', '.######', '..##...', '...#...', '.......'], right: ['.......', '...#...', '...##..', '######.', '...##..', '...#...', '.......'],   // (the arrow keys)
  };
  const TINT = { A: GL, B: '#ff7a7a', X: '#7aa8ff', Y: COL.yellow, pcross: '#8ab4ff', pround: '#ff7a7a', psquare: '#ff9ad8', ptri: GL };
  const dev = { kind: host && host.deck ? 'pad' : 'keys', make: host && host.deck ? 'deck' : 'xbox', PAD, get sig() { return dev.kind + dev.make; },
    use(kind, gp) {
      let make = dev.make; if (kind === 'pad' && gp) { const id = String(gp.id).toLowerCase(); make = /054c|playstation|dualsense|dualshock|^wireless controller/.test(id) ? 'ps' : /057e|nintendo|switch|joy-con|pro controller/.test(id) ? 'nintendo' : /28de|steam|valve/.test(id) || host && host.deck ? 'deck' : 'xbox'; }
      if (kind === dev.kind && make === dev.make) return; dev.kind = kind; dev.make = make; for (const f of told) f();
    },
    // the sign of the key or the button that does `code`: { t: its letters or its mark, w: how wide } (null: a pad has none for it)
    sign(code, letter, race) { return dev.signs([code], [letter], race === true ? 'race' : race || 'menu')[0] || null; },
    // all the signs of these keys together, in PAD's race, menu or ed: letters, what is printed on the keyboard's; of a pad every button that does it, the
    // cross's arms as one cross
    signs(codes, letters, mode, kind = dev.kind, make = dev.make) {
      if (kind !== 'pad') return letters.map(t => ({ t, w: MARK[t] ? 11 : Math.max(11, (slim() ? long(t, slim()) : 5) + 6) }));
      const l = codes.flatMap(c => PAD[mode][c] == null ? [] : PAD[mode][c]).map(n => NAMES[make][n]), arms = l.filter(t => /^d.$/.test(t)).map(t => t[1]).join('');
      return [...(arms ? ['d' + arms] : []), ...l.filter(t => !/^d.$/.test(t))].map(t => ({ t, w: t.length > 1 && !MARK[t] && t[0] !== 'd' ? 17 : 11, pad: true }));
    },
    draw(p, s, x, y, hot, dn) {
      if (!s.pad) { p.button(x, y, s.w, 11, hot, dn, 1); const m = MARK[s.t]; if (!m) p.text(s.t, x + s.w / 2 - 1.5, y + 2, WH, slim(), hot ? GD : K, 'center'); else for (const [o, c] of [[1, hot ? GD : K], [0, WH]]) m.forEach((r, j) => [...r].forEach((ch, i) => { if (ch === '#') p.box(x + 2 + i + o, y + 2 + j + o, 1, 1, c); })); return; }
      if (/^d[udlr]+$/.test(s.t)) {   // (the cross: the arms to press lit)
        p.box(x + 4, y, 3, 11, LT); p.box(x, y + 4, 11, 3, LT); const c = hot ? GL : COL.yellow, a = s.t.slice(1); if (a.includes('u')) p.box(x + 4, y, 3, 4, c); if (a.includes('d')) p.box(x + 4, y + 7, 3, 4, c); if (a.includes('l')) p.box(x, y + 4, 4, 3, c); if (a.includes('r')) p.box(x + 7, y + 4, 4, 3, c); return;
      }
      p.round(x, y, s.w, 11, hot ? GL : LT, 3); p.round(x + 1, y + 1, s.w - 2, 9, dn ? COL.focus : '#242424', 2); const m = MARK[s.t], c = TINT[s.t] || WH;
      if (m) m.forEach((r, j) => [...r].forEach((ch, i) => { if (ch === '#') p.box(x + 2 + i, y + 2 + j, 1, 1, c); })); else p.text(s.t, x + s.w / 2 - .5, y + 2, c, slim(), 0, 'center');
    } };
  addEventListener('keydown', () => dev.use('keys'), true);

  // ---- a button of the page's own, by itself (in a menu drawn in one piece: press): stone, a word, a picture before it
  const coarse = matchMedia('(pointer: coarse)'), made = new Map(); by.change(() => made.forEach((f, el) => { if (el.isConnected) f(); else made.delete(el); }));
  // (the game's letters end at ~; a dash or a times sign from the page would be read out of the middle of another letter)
  const plain = s => String(s).replace(/\u00d7/g, 'x').replace(/\u00b0/g, ' degrees').replace(/[\u2018\u2019]/g, "'").replace(/[^\n -~]/g, '');
  function button(word, { id, icon: ic, green, tip, code, full } = {}) {
    const el = document.createElement('button'), a = sheet(), pic = ic && ICON[ic]; if (id) el.id = id; el.type = 'button'; if (tip) el.title = tip; el.setAttribute('aria-label', full || word); el.appendChild(a.cv);
    el.style.cssText = 'position: absolute; padding: 0; border: 0; background: none; outline: 0; cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent';
    let over = false, down = false, drawn = '', w = 0, h = 0, u = 0; made.set(el, draw);
    for (const [ev, f] of [['pointerenter', e => { over = e.pointerType !== 'touch'; }], ['pointerleave', () => { over = down = false; }], ['pointerdown', () => { down = true; }], ['pointerup', () => { down = false; }], ['pointercancel', () => { down = false; }], ['focus', () => {}], ['blur', () => {}]]) el.addEventListener(ev, e => { f(e); draw(); });
    for (const ev of ['pointerdown', 'pointerup', 'pointermove', 'click']) el.addEventListener(ev, e => e.stopPropagation());   // (not the game's mouse)
    // (a picture and its word stand in the middle together, five dots apart, measured by what is drawn of them; a pad's sign in the picture's place does the same)
    const ink = pic ? [Math.min(...pic.map(q => q.indexOf('#')).filter(q => q >= 0)), Math.max(...pic.map(q => q.lastIndexOf('#'))) + 1] : [0, 0], need = () => word ? inked(word)[1] - inked(word)[0] + (pic ? Math.max(11, ink[1] - ink[0]) + 19 : 14) : 24;
    function draw() {
      if (!w || !ready()) return; const foc = !by.mouse && (el.matches(':focus-visible') || !!el.dataset.on), lit = by.mouse && over, sg = code && dev.kind === 'pad' ? dev.sign(code) : null, k = [word, w, h, u, lit, down, foc, sg && sg.t].join(); if (k === drawn) return; drawn = k;
      a.size(w, h, u); const f = down ? 1 : 0, sh = green ? GD : K;
      if (pic && (!word || w < need())) { a.button(0, 0, w, h, green, down); if (sg) dev.draw(a, sg, (w - sg.w) >> 1, ((h - 11) >> 1) + f, false, false); else a.icon(ic, (w - pic[0].length) >> 1, ((h - pic.length) >> 1) + f, WH, sh); }   // (no room for the word)
      else if (pic) { const iw = sg ? sg.w : ink[1] - ink[0], [t0, t1] = inked(word), x = Math.floor((w - iw - 5 - t1 + t0) / 2); a.button(0, 0, w, h, green, down); if (sg) dev.draw(a, sg, x, ((h - 11) >> 1) + f, false, false); else a.icon(ic, x - ink[0], ((h - pic.length) >> 1) + f, WH, sh); a.text(word, x + iw + 5 - t0, ((h - 8) >> 1) + f, WH, slim(), sh); } else a.press({ x: 0, y: 0, w, h }, word, { green, down });
      if (foc) a.band({ x: 0, y: 0, w, h }, 0, 2, 2, 1, COL.red); else if (lit) a.hover({ x: 0, y: 0, w, h });
    }
    return { el, get need() { return need(); }, off() { over = down = false; }, say(s) { word = s; el.setAttribute('aria-label', full || s); draw(); },
      at(w2, h2, u2, x, y) { w = w2; h = h2; u = u2; if (x != null) { el.style.left = x * u + 'px'; el.style.top = y * u + 'px'; } draw(); } };
  }

  // ---- a message: a small stone frame round a black display. Its lines each at their place: the same frame and size, only
  // those that changed are drawn (the performance box, twice a second beside a race whose speed it measures)
  function sign() {
    const a = sheet(); let was = [], size = ''; a.cv.setAttribute('role', 'status');
    const api = { el: a.cv, w: 0, h: 0, show(ls, u, w = 0) {
      if (!ready()) return false; const f = slim(), of = l => typeof l === 'string' ? [[l, COL.teal]] : l, len = l => of(l).reduce((n, q) => (q[2] || n) + long(q[0], f) + 6, 0) - 6;
      w = Math.max(w, ...ls.map(l => len(l) + 15)); const h = ls.length * 10 + 11, k = [w, h, u, f === hud.slim].join();
      if (k !== size) { size = k; was = []; a.size(w, h, u); a.button(0, 0, w, h); a.display({ x: 3, y: 3, w: w - 6, h: h - 6 }); api.w = w; api.h = h; }
      ls.forEach((l, i) => { const s = JSON.stringify(l); if (was[i] === s) return; if (was[i]) a.box(4, 6 + i * 10, w - 8, 10, K); was[i] = s; let x = 7; for (const [t, col, at] of of(l)) { if (at) x = 7 + at; a.text(t, x, 6 + i * 10, col, f); x += long(t, f) + 6; } });
      return true;
    } };
    return api;
  }

  // ---- the buttons that open the page's menus: small, stone, a picture and a word, side by side at the top right of the picture, level with the
  // "(H) HD mode" at its top left and with letters of its size; for a finger, 40 px high at least. On the track menu (the one they are for) there
  // is a free strip there: right of the track's name and FASTEST TIME, which end at 212 of the game's 320, and above the record's line, at 28 of 200
  const FREE = { x: 212, y: 28 };
  function opener(id, word, ic, tip, code, full) {   // (code: the key that does the same; a pad's own sign for it stands in the picture's place while you play with one)
    const b = button(word, { id, icon: ic, tip, code, full }), el = b.el; el.style.position = 'fixed'; el.style.zIndex = 5; el.style.display = 'none'; document.body.appendChild(el);
    let put = '';
    function place(on, row) {
      const d = on ? 'block' : 'none'; if (el.style.display !== d) { el.style.display = d; b.off(); }
      if (!on || !ready()) return; row = row || [api];
      const r = document.getElementById('screen').getBoundingClientRect(), hr = document.getElementById('gl').getBoundingClientRect(), g = hr.width ? hr : r, mg = g.height * 0.04, side = innerWidth - g.right, dpr = devicePixelRatio || 1;
      row = row.filter(o => o === api || !o.away || !o.away()); const n = row.length, i = row.indexOf(api), need = Math.max(...row.map(o => o.need)), high = u => Math.max(18, coarse.matches ? Math.ceil(40 / u) : 0), wide1 = (o, w) => o.need <= 24 ? Math.max(24, coarse.matches ? Math.ceil(40 / u) : 0) : w, all = (w, u) => (row.reduce((s, o) => s + wide1(o, w) + 3, 0) - 3) * u;
      let u = whole(Math.max(1.6, r.height / 360)), w = need, top, right; const small = dpr > 1.5 ? Math.ceil(1.25 * dpr) / dpr : 1.5, over = g.top >= high(u) * u + 8, beside = side >= all(w, u) + 8;
      if (beside) { top = Math.round(g.top + mg * 0.8); right = Math.round((side - all(w, u)) / 2); }   // (black beside the picture: in the middle of it)
      else {
        // (the strip: all of one size, smaller dots until they fit, then the pictures alone. Over the picture, in the black of an upright phone: its whole width)
        right = Math.round(side + Math.min(mg * 0.8, 24)); const wide = innerWidth - right - (over ? g.left + 8 : r.left + FREE.x * r.width / 320), deep = over ? 1e9 : r.top + FREE.y * r.height / 200 - g.top - 2;
        const fits = (w, u) => all(w, u) <= wide && high(u) * u <= deep; const st = dpr > 1.5 ? 1 / dpr : .25; while (!fits(w, u) && u - st >= small) u -= st; if (!fits(w, u)) { w = Math.max(24, coarse.matches ? Math.ceil(40 / u) : 0); }
        const h = high(u) * u; top = over ? Math.round(g.top - h - 6) : Math.round(g.top + Math.max(0, Math.min(mg * 0.8, deep - h)));
      }
      const mine = wide1(api, w); b.at(mine, high(u), u);   // (drawn only when something changed)
      const k = top + ',' + right + ',' + u + ',' + w + ',' + i + ',' + n; if (k === put) return; put = k;
      el.style.top = `max(${top}px, env(safe-area-inset-top))`; el.style.right = `calc(max(${right}px, env(safe-area-inset-right)) + ${row.slice(i + 1).reduce((s, o) => s + wide1(o, w) + 3, 0) * u}px)`;
    }
    const api = { el, place, get need() { return b.need; } }; return api;
  }

  // ---- a piece of the page's laid over the game's own picture, in its dots (320 x 200 of them) and its letters, with buttons in
  // it: the track editor's tabs (qol.js), the Options screen's second box (below). at(x, y, w, h, sig, paint): over those dots,
  // painted again when sig or the size is another one; paint(fill, word): fill(x, y, w, h, colour) in dots from its corner,
  // word(s, x, y, colour, size): its middle there, size 1 the game's own letters
  const inks = {};
  const ink = s => { if (inks[s]) return inks[s]; const f = wide(), c = document.createElement('canvas'), w = long(s, f); c.width = w; c.height = 8; const q = c.getContext('2d', { willReadFrequently: true }); run(q, f, s, 0, 8, '0,0,0'); const d = q.getImageData(0, 0, w, 8).data, l = []; let y0 = 8, y1 = 0; for (let y = 0; y < 8; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 127) { l.push([x, y]); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return inks[s] = { w, y0, h: y1 - y0 + 1, l }; };
  function inlay(id) {
    const el = document.createElement('div'), cv = document.createElement('canvas'), g = cv.getContext('2d'); let drawn = ''; el.id = id; el.style.cssText = 'position: fixed; z-index: 5; display: none';
    cv.style.cssText = 'position: static; display: block; transform: none; pointer-events: none'; el.appendChild(cv); document.body.appendChild(el);
    const all = [];
    const b = { el, all, on: false,
      button(word, tip, click) {   // (see-through, over what is painted; o.over: the mouse on it; o.lay(x, w, y, h): its place, in shares of the box)
        const e = document.createElement('button'), o = { el: e, word, on: false, get over() { return o.on && by.mouse; }, get lit() { return o.over || !by.mouse && (!!e.dataset.on || e.matches(':focus-visible')); }, lay(x, w, y = 0, h = 1) { e.style.left = x * 100 + '%'; e.style.width = w * 100 + '%'; e.style.top = y * 100 + '%'; e.style.height = h * 100 + '%'; } }; e.type = 'button'; e.title = tip; e.setAttribute('aria-label', word);
        e.style.cssText = 'position: absolute; top: 0; height: 100%; padding: 0; border: 0; background: none; outline: 0; cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent';
        e.addEventListener('pointerenter', v => { o.on = v.pointerType !== 'touch'; }); e.addEventListener('pointerleave', () => { o.on = false; });
        for (const ev of ['pointerdown', 'pointerup', 'pointermove', 'click']) e.addEventListener(ev, v => v.stopPropagation());   // (not the game's mouse)
        e.addEventListener('click', v => { if (v.detail) e.blur(); click(); }); el.appendChild(e); all.push(o); return o;
      },
      hide() { if (b.on) { b.on = false; el.style.display = 'none'; drawn = ''; for (const o of all) o.on = false; } },
      at(x, y, w, h, sig, paint) {
        const r = document.getElementById('screen').getBoundingClientRect(), dpr = devicePixelRatio || 1, W = Math.round(w * r.width / 320 * dpr), H = Math.round(h * r.height / 200 * dpr), l = r.left + x * r.width / 320 + 'px', t = r.top + y * r.height / 200 + 'px';
        if (!b.on) { b.on = true; el.style.display = 'block'; } if (el.style.left !== l) el.style.left = l; if (el.style.top !== t) el.style.top = t;
        const k = [W, H, sig, all.map(o => [o.lit, o.over])].join(); if (k === drawn) return; drawn = k;
        cv.width = W; cv.height = H; cv.style.width = W / dpr + 'px'; cv.style.height = H / dpr + 'px'; const ux = W / w, uy = H / h, X = v => Math.round(v * ux), Y = v => Math.round(v * uy);
        paint((x, y, w, h, c) => { g.fillStyle = c; g.fillRect(X(x), Y(y), X(x + w) - X(x), Y(y + h) - Y(y)); }, (s, x, y, c, size = 1) => {
          // (on whole pixels where there are enough of them)
          const m = ink(s), k = [ux, uy].map(u => { const p = Math.round(u * size); return size === 1 ? u : Math.abs(p / u - size) < 0.08 ? p : u * size; }), ox = Math.round(X(x) - m.w * k[0] / 2), oy = Math.round(y * uy - m.h * k[1] / 2); g.fillStyle = c;
          for (const [i, j] of m.l) { const x0 = Math.round(i * k[0]), y0 = Math.round((j - m.y0) * k[1]); g.fillRect(ox + x0, oy + y0, Math.round((i + 1) * k[0]) - x0, Math.round((j - m.y0 + 1) * k[1]) - y0); }
        });
      } };
    return b;
  }

  // ---- the Options screen's second box, under the game's own and like it: the page's menus (Effects, Wheel, Controls, and on a phone
  // Files), side by side, or where that sets them too close two by two, under the game's own lines. option(id, word, tip, order, click): its place(on), each picture, says whether it is there now
  let more = null; const opts = [];
  const px = (x, y) => rgb[scr[y * 320 + x]] & 0xFFFFFF, RED = 0x0000AA;
  // (the game's box of them, whole: its red frame, looked for down the middle, and its name inside at the top; else null, as with another box over it)
  function listBox() {
    let y0 = 20; while (y0 < 100 && px(200, y0) !== RED) y0++; if (y0 === 100) return null; let y1 = y0 + 1; while (y1 < 190 && px(200, y1) !== RED) y1++;
    let x0 = 200, x1 = 200; while (x0 > 1 && px(x0 - 1, y0) === RED) x0--; while (x1 < 318 && px(x1 + 1, y0) === RED) x1++;
    const m = ink('Options'); let hit = 0; for (const [i, j] of m.l) { for (const dx of [2, 3, 4]) if (px(x0 + dx + i, y0 + 5 + j - m.y0) === 0xFFFFFF) { hit++; break; } }
    return hit > m.l.length * 0.95 && y1 < 175 ? { x0, x1, y0, y1 } : null;
  }
  // (the line of it the game has lit, white with black letters: where; else null)
  function litLine(b) {
    let y0 = 0, y1 = 0, x0 = 320, x1 = 0; for (let y = b.y0 + 12; y < b.y1; y++) for (let x = b.x0 + 1, n = 0; x < b.x1; x++) { n = px(x, y) === 0xFFFFFF ? n + 1 : 0; if (n > 16) { y0 = y0 || y; y1 = y; x0 = Math.min(x0, x - n + 1); x1 = Math.max(x1, x); } }
    return y0 ? { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } : null;
  }
  function option(id, word, tip, order, click) {
    if (!more) {
      more = inlay('optmore'); const dim = inlay('optdim'); dim.el.style.pointerEvents = 'none';
      const tick = () => {
        requestAnimationFrame(tick); const l = opts.filter(o => o.on).sort((a, b) => a.order - b.order), b = l.length && ready() ? listBox() : null; if (!b) { more.hide(); dim.hide(); return; }
        const w = b.x1 - b.x0 + 8, ws = l.map(o => ink(o.word).w), gap = (w - 9 - ws.reduce((a, v) => a + v, 0)) / (l.length + 1), two = gap < 11, h = two ? 40 : 26, at = []; let x = 4.5 + gap;   // (at: each word's middle and line, and its button: from, to)
        // (the words spread evenly; each word's button to the middle of the gaps beside it. Closer than two words of a line: in two lines, two and two, from where the game's own begin)
        if (two) { const x2 = Math.max(8 + Math.max(...ws.filter((_, i) => !(i & 1))) + 14, w >> 1); ws.forEach((v, i) => at.push({ x: (i & 1 ? x2 : 8) + v / 2, y: i >> 1, a: i & 1 ? x2 - 7 : 0, z: i & 1 ? w : x2 - 7 })); }
        else ws.forEach((v, i) => { at.push({ x: x + v / 2, y: 0, a: i ? x - gap / 2 : 0, z: i < l.length - 1 ? x + v + gap / 2 : w }); x += v + gap; });
        for (const o of opts) { const d = o.on ? '' : 'none'; if (o.b.el.style.display !== d) o.b.el.style.display = d; } l.forEach((o, i) => { const q = at[i]; o.b.lay(q.a / w, (q.z - q.a) / w, two ? q.y / 2 : 0, two ? .5 : 1); });
        more.at(b.x0 - 4, b.y1 + 8, w, h, l.map(o => o.word).join(), (fill, put) => {
          fill(0, 0, w, h, '#000'); fill(4, 4, w - 7, 1, '#aa0000'); fill(4, h - 4, w - 7, 1, '#aa0000'); fill(4, 4, 1, h - 7, '#aa0000'); fill(w - 4, 4, 1, h - 7, '#aa0000');
          l.forEach((o, i) => { const q = at[i], y = 13.5 + 13 * q.y, e = two ? 2 : 3; if (o.b.lit) fill(q.x - ws[i] / 2 - e, y - 5.5, ws[i] + 2 * e, 11, '#fff'); put(o.word, q.x, y, o.b.lit ? '#000' : '#fff'); });
        });
        // (one of these lit: the game's own line, lit as ever, is drawn as the others are, or two were marked at once)
        const r = l.some(o => o.b.lit) && litLine(b); if (!r) { dim.hide(); return; }
        dim.at(r.x - 1, r.y - 1, r.w + 2, r.h + 2, [r.x, r.y, r.w].join(), fill => { fill(0, 0, r.w + 2, r.h + 2, '#000'); for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) if (px(r.x + i, r.y + j) !== 0xFFFFFF) fill(i + 1, j + 1, 1, 1, '#fff'); });
      }; requestAnimationFrame(tick);
    }
    const o = { on: false, order, word, b: more.button(word, tip, () => click()) }; o.b.el.id = id; opts.push(o);
    return { el: o.b.el, place(on) { o.on = on; } };
  }

  // ---- the slim alphabet as a real font, made here from the game's own dots: in a text box the page's letters can be
  // chosen, copied and typed, and still be the game's. Each row of a letter's dots: its runs, as boxes. 128 units to a dot,
  // 8 dots to the font's size, a dot of it on the screen's own pixels wherever the page's dots are
  let faced = null;
  function face() {
    const f = slim(); if (!f) return ''; if (faced === f) return 'stunts-slim';
    faced = f;
    try {
      const U = 128, w16 = (...v) => v.flatMap(n => [n >> 8 & 255, n & 255]), w32 = (...v) => v.flatMap(n => w16(n >>> 16, n)), txt = s => [...s].map(c => c.charCodeAt(0)), pad4 = a => { while (a.length & 3) a.push(0); return a; };
      const fixed = f[0x10] | f[0x11] << 8, glyf = [], loca = [0], hmtx = []; let most = 0;
      const add = (rows, w) => {   // (rows: 8 of them, each a list of runs [from, to])
        const pts = [], ends = []; rows.forEach((q, r) => { for (const [a, b] of q) { pts.push([a, 8 - r], [b, 8 - r], [b, 7 - r], [a, 7 - r]); ends.push(pts.length - 1); } });
        hmtx.push(...w16(w * U, pts.length ? Math.min(...pts.map(p => p[0])) * U : 0)); most = Math.max(most, pts.length);
        if (pts.length) { const xs = pts.map(p => p[0] * U), ys = pts.map(p => p[1] * U), step = v => w16(...v.map((n, i) => n - (i ? v[i - 1] : 0)));
          const g = [...w16(ends.length, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), ...ends, 0), ...pts.map(() => 1), ...step(xs), ...step(ys)]; for (const b of pad4(g)) glyf.push(b); }
        loca.push(glyf.length);
      };
      add([], 4);
      for (let ch = 32; ch < 127; ch++) {
        const o = f[0x16 + 2 * ch] | f[0x17 + 2 * ch] << 8, w = o ? fixed || f[o] : 4, at = fixed ? o : o + 1, nb = (w + 7) >> 3;
        add(o ? Array.from({ length: 8 }, (_, r) => { const q = []; for (let b = 0; b < w; b++) if (f[at + r * nb + (b >> 3)] & (0x80 >> (b & 7))) { if (q.length && q[q.length - 1][1] === b) q[q.length - 1][1]++; else q.push([b, b + 1]); } return q; }) : [], w);
      }
      const N = loca.length - 1, names = [[1, 'stunts-slim'], [2, 'Regular'], [4, 'stunts-slim'], [6, 'stunts-slim']]; let at = 0;
      const recs = names.flatMap(([id, s]) => { const r = w16(3, 1, 0x409, id, s.length * 2, at); at += s.length * 2; return r; });
      const T = {
        'OS/2': [...w16(4, 5 * U, 400, 5, 0, ...Array(10).fill(U), 0), ...Array(10).fill(0), ...w32(1, 0, 0, 0), ...txt('none'), ...w16(0x40, 32, 126, 8 * U, -2 * U, 0, 8 * U, 2 * U), ...w32(1, 0), ...w16(5 * U, 7 * U, 0, 32, 1)],
        cmap: [...w16(0, 1, 3, 1), ...w32(12), ...w16(4, 32, 0, 4, 4, 1, 0, 126, 0xFFFF, 0, 32, 0xFFFF, 1 - 32, 1, 0, 0)],
        glyf, head: [...w32(0x10000, 0x10000, 0, 0x5F0F3CF5), ...w16(3, 8 * U), ...w32(0, 0, 0, 0), ...w16(0, 0, 8 * U, 8 * U, 0, 8, 2, 1, 0)],
        hhea: [...w32(0x10000), ...w16(8 * U, -2 * U, 0, 8 * U, 0, 0, 8 * U, 1, 0, 0, 0, 0, 0, 0, 0, N)],
        hmtx, loca: w32(...loca), maxp: [...w32(0x10000), ...w16(N, most, most >> 2, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0)],
        name: [...w16(0, names.length, 6 + 12 * names.length), ...recs, ...names.flatMap(([, s]) => w16(...txt(s)))], post: [...w32(0x30000, 0), ...w16(-U, U), ...w32(fixed ? 1 : 0, 0, 0, 0, 0)],
      };
      const tags = Object.keys(T).sort(), dir = [], body = []; let off = 12 + 16 * tags.length;
      for (const t of tags) { const n = T[t].length, b = pad4(T[t]); let sum = 0; for (let i = 0; i < b.length; i += 4) sum = sum + ((b[i] << 24 | b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3]) >>> 0) >>> 0; dir.push(...txt(t), ...w32(sum, off, n)); for (const v of b) body.push(v); off += b.length; }
      const ff = new FontFace('stunts-slim', Uint8Array.from([...w32(0x10000), ...w16(tags.length, 128, 3, tags.length * 16 - 128), ...dir, ...body]).buffer); document.fonts.add(ff); ff.load().catch(() => {});   // (a browser that won't have it: the next font named)
    } catch (_) {}
    return 'stunts-slim';
  }
  return { COL, ICON, ready, wide, slim, long, inked, lines, dots, whole, painter, sheet, by, button, sign, plain, opener, inlay, option, listBox, face, dev };
})();
