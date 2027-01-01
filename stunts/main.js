// The page's side of the game, started by index.html once the game's code is made (boot.js): shows the screen, sends
// keys, draws the HD view. Uses window.stuntsBoot = { files (yours, or null for the developer copy), code }.
'use strict';
// (a new version of the site put up while the welcome screen was open: this file the new one, the page's others the old,
// and two versions' parts don't fit together. The page again instead, all of it new, straight into the game; once only)
if (self.stuntsBuild !== '__BUILD__') {
  let again = true;
  try { again = sessionStorage.getItem('stunts-restart') === '__BUILD__'; if (!again) { sessionStorage.setItem('stunts-restart', '__BUILD__'); sessionStorage.setItem('stunts-restart-go', '1'); } } catch (_) {}
  if (!again) { self.stuntsReloading = true; location.reload(); throw new Error('a new version of the page: loading it again'); }
}
// The original game runs in a worker (worker.js).
const canvas = document.getElementById('screen'), g = canvas.getContext('2d');
const memory = new SharedArrayBuffer(0x110000), palette = new SharedArrayBuffer(768), keys = new SharedArrayBuffer(4 * 1040);
const mem = new Uint8Array(memory), pal = new Uint8Array(palette), k = new Int32Array(keys);
const img = g.createImageData(320, 200), px = new Uint32Array(img.data.buffer), rgb = new Uint32Array(256);

// files the game saved (replays, tracks, high scores) live in localStorage
// (a browser that keeps nothing for the page: none; one that can't be read: left out, and where it is)
const saved = {};
try {
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key.startsWith('stunts:')) try { saved[key.slice(7)] = Uint8Array.from(atob(localStorage.getItem(key)), c => c.charCodeAt(0)); } catch (_) {}
  }
} catch (_) {}
// your last car, opponent and track (the worker sends them as they change), and a shared inbox for files
// dropped on the page (qol.js)
let prefs = null;
try { const p = localStorage.getItem('stunts-prefs'); if (p) prefs = Uint8Array.from(atob(p), c => c.charCodeAt(0)); } catch (_) {}
const inbox = new SharedArrayBuffer(32 + 256 * 1024);
// the mouse, for the game's mouse driver (int 33h in dos.js): [0] present, [1] x, [2] y (0..65535 across the
// 4:3 screen), [3] buttons
const mouse = new SharedArrayBuffer(16), mouseI = new Int32Array(mouse);
Atomics.store(mouseI, 0, /[?&]nomouse/.test(location.search) ? 0 : 1);
function pointer(e) {
  if (pointer.fake) return;   // (a press the page is making on the game's behalf: see afterDelete in qol.js)
  const r = canvas.getBoundingClientRect();
  // (beside the 4:3 picture, where the arrow goes too, arrow.js, the game has it at the picture's edge, and a press there is none of the game's)
  const over = e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom;
  // (let go outside the picture: the drag and the game's button end all the same)
  if (!over && e.type === 'pointerup') { pointer.drag = pointer.downInMenu = false; Atomics.store(mouseI, 3, 0); if (typeof view !== 'undefined' && view && view.pointer) view.pointer = { ...view.pointer, b: 0, t: performance.now() }; return; }
  // (a replay playing is a race view too, but its panel is worked with the mouse: the pointer stays the game's there)
  const driving = typeof view !== 'undefined' && view && view.raceView && performance.now() - (view.lastFrame || 0) < 300
    && !mem[(StuntsCode.DSEG << 4) + StuntsCode.SYM.game_replay_mode];
  // (paused, a press beside the picture, on the 3D view: any press goes on, as one on the picture; not a button of the page's, nor a menu)
  if (!over && e.type === 'pointerdown' && e.pointerType === 'touch' && window.stuntsPaused && (e.target === glCanvas || e.target === sidesCanvas)) Atomics.store(mouseI, 3, 1);
  // (while driving the mouse is the page's, but for a race driven with it: Driving input device, Mouse, in the game's Options)
  if (driving && (e.pointerType === 'touch' || !mem[(StuntsCode.DSEG << 4) + StuntsCode.SYM.byte_3B8F2]) || !over && e.pointerType === 'touch') return;
  if (e.type === 'pointerdown') pointer.out = !over && !driving && !(window.stuntsPaused && [glCanvas, sidesCanvas, document.body, document.documentElement].includes(e.target));
  // (the game at its keys sees the mouse again by its place changing, which beside the picture it need not: a dot or two to and fro then)
  pointer.nudge = e.type === 'pointermove' && !mem[(StuntsCode.DSEG << 4) + StuntsCode.SYM.kbormouse] && !pointer.nudge;
  const mx = Math.max(0, Math.min(65535, Math.round((e.clientX - r.left) / r.width * 65535)));
  Atomics.store(mouseI, 1, pointer.nudge ? mx < 32768 ? mx + 420 : mx - 420 : mx);
  Atomics.store(mouseI, 2, Math.max(0, Math.min(65535, Math.round((e.clientY - r.top) / r.height * 65535))));
  // (the track menu's 3D overview is turned by dragging: presses over it, between the title and the buttons, are not
  // the game's, which would open the track picker)
  // (only where the overview itself shows: the track picker or any dialog over it takes its clicks as before)
  const rx = (e.clientX - r.left) / r.width, ry = (e.clientY - r.top) / r.height;
  let onPreview = typeof view !== 'undefined' && view && view.previewView && ry > 0.1 && ry < 0.82 && overviewAt(rx, ry);   // (beside the picture too)
  // (a drag that began on the overview stays the overview's until let go, wherever it passes: not a press on a button)
  if (e.type === 'pointerdown') pointer.drag = !!onPreview; else if (!e.buttons) pointer.drag = false;
  if (pointer.drag && e.buttons) onPreview = true;
  // (and a press that began before the track menu came up, as the click on the main menu's Track sign: not a click in it)
  const inMenu = typeof view !== 'undefined' && view && view.previewView;
  if (e.type === 'pointerdown') pointer.downInMenu = inMenu; else if (!e.buttons) pointer.downInMenu = false;
  if (e.buttons != null) Atomics.store(mouseI, 3, onPreview || pointer.out || (inMenu && !pointer.downInMenu) ? 0 : (e.buttons & 1 ? 1 : 0) | (e.buttons & 2 ? 2 : 0));
  // (and for the track menu's 3D overview, turned by dragging: 0..1 across the picture, and the buttons held)
  if (typeof view !== 'undefined' && view) view.pointer = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, t: performance.now(), b: onPreview ? e.buttons || 0 : 0 };
}
addEventListener('pointermove', pointer); addEventListener('pointerdown', pointer); addEventListener('pointerup', pointer);
// (a touch the system takes over, for a gesture of its own: let go for the game too)
addEventListener('pointercancel', () => { pointer.drag = pointer.downInMenu = pointer.out = false; Atomics.store(mouseI, 3, 0); if (typeof view !== 'undefined' && view && view.pointer) view.pointer = { ...view.pointer, b: 0 }; });
// is the track menu's 3D overview showing at this point (0..1 across the picture; beside it, what is at its edge)? (over
// the track picker or a dialog, those are the box's own)
function overviewAt(rx, ry) {
  const i = Math.max(0, Math.min(199, Math.floor(ry * 200))) * 320 + Math.max(0, Math.min(319, Math.floor(rx * 320)));
  return scr[i] === StuntsHires.KEY && !!mk[i];
}
// (the button still held from a click before the track menu came up: let go for the game at once)
setInterval(() => { if (typeof view !== 'undefined' && view && view.previewView && !pointer.downInMenu && Atomics.load(mouseI, 3)) Atomics.store(mouseI, 3, 0); }, 15);
// (the track menu's overview asked for while the page draws nothing: hires-view.js, takeTrack)
setInterval(() => { if (typeof view !== 'undefined' && view && view.modern) try { view.takeTrack(); } catch (e) { console.error(e); } }, 250);
// the wheel zooms the track menu's 3D overview (in: closer; clamped in renderPreview)
addEventListener('wheel', e => {
  const r = canvas.getBoundingClientRect();
  if (typeof view === 'undefined' || !view || view.pvT0 == null || !view.previewView || !view.previewShown) return;   // (only once it is seen: a swipe in the main menu zoomed the next one right in, one hill all over the window)
  if (document.querySelector('dialog[open]')) return;   // (a menu or the import / export box over it: the wheel is theirs)
  if (e.clientY < r.top || e.clientY >= r.bottom) return;
  const d = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
  e.preventDefault();
  // over a dialog on the overview (the track picker): the wheel scrolls its list, a step per notch, as the arrow keys do
  const wx = (e.clientX - r.left) / r.width, wy = (e.clientY - r.top) / r.height;
  if (view.previewView && !overviewAt(wx, wy)) {   // (under the pointer: not the overview)
    if (wy < 0.1 || wy >= 0.82) return;   // (the title or the menu's buttons: the wheel does nothing there)
    wheelAcc += d; const step = 100;   // (a mouse wheel's notch: one line)
    while (Math.abs(wheelAcc) >= step) {
      const code = wheelAcc > 0 ? 'ArrowDown' : 'ArrowUp'; wheelAcc -= Math.sign(wheelAcc) * step;
      dispatchEvent(new KeyboardEvent('keydown', { code, key: code })); setTimeout(() => dispatchEvent(new KeyboardEvent('keyup', { code, key: code })), 40);
    }
    return;
  }
  wheelAcc = 0;
  view.pvZoomTo = Math.max(0.1, Math.min(1.25, (view.pvZoomTo || 1) * Math.exp(d * 0.0012)));   // (in close enough to look round the scenery)
}, { passive: false });
let wheelAcc = 0;
addEventListener('contextmenu', e => e.preventDefault());
const worker = new Worker('worker.js?v=__BUILD__');
worker.onerror = () => { const el = document.getElementById('err'); if (el.hidden) { el.hidden = false; el.textContent = 'A part of the game did not load. Load the page again.'; } };
worker.onmessage = e => {
  const m = e.data;
  if (m.type === 'prefs') { let s = ''; for (const b of m.data) s += String.fromCharCode(b); try { localStorage.setItem('stunts-prefs', btoa(s)); } catch (_) {} }
  if (m.type === 'save') { saved[m.name] = m.data; let s = ''; for (const b of m.data) s += String.fromCharCode(b); try { localStorage.setItem('stunts:' + m.name, btoa(s)); } catch (_) { if (window.qolSay) qolSay('Browser storage full: ' + m.name + ' not kept'); } }
  if (m.type === 'delete') { try { localStorage.removeItem('stunts:' + m.name); } catch (_) {} delete saved[m.name]; }
  if (m.type === 'error') { const el = document.getElementById('err'); el.hidden = false; el.textContent = m.message; }
  if (m.type === 'fatal') { try { sessionStorage.setItem('stunts-stopped', m.text); } catch (_) {} }   // (said on the welcome page after the reload)
  if (m.type === 'exit') { if (window.stuntsHost && stuntsHost.quit) stuntsHost.quit(); else location.reload(); }   // (the game's exit to DOS: in the app, the app closes; on the site, the game starts again)
  if (m.type === 'editor') { window.stuntsEditor = m.on; window.stuntsEditorAt = m.at; }   // (the track editor up: its button for the terrain pieces, qol.js)
  if (m.type === 'pause') window.stuntsPaused = m.screen;   // (the race paused with P: the screen without the PAUSE box, else null; for the Effects menu, fx.js)
  if ((m.type === 'menu' || m.type === 'race') && window.StuntsSurprise && view && view.modern) m.type === 'menu' ? StuntsSurprise.menu(view) : StuntsSurprise.race(view, m.live);   // (out of a race; the race routine begins: hires-surprise.js)
  if (m.type === 'filebox') { window.stuntsFilebox = m.on; window.stuntsPicker = m.on === '.trk'; }   // (the game's Load or Save up; the list of tracks: no Import box over it, qol.js)
  if (m.type === 'line') window.stuntsLine = m.line;   // (the game reads a line of text: { at, n }, else null; for the pad's keyboard, qol.js)
  if (m.type === 'box') window.stuntsBox = m.on;   // (a box of the game's up, a question or a message)
  if (m.type === 'options') window.stuntsOptions = m.on;   // (the game's Options screen up: the Wheel button, lgffb.js)
  if (m.type === 'mt32') { stuntsMt32.state = 'failed: ' + m.error; if (window.qolSay) qolSay('MT-32 music could not play. Turn it off in Effects (E), on the Sound page, for the usual music'); }   // (its driver stopped: dos.js, audioDriver)
  if (m.type === 'card') stuntsCard.fail(m.error);   // (the score can't be had: the AdLib)
  if (m.type === 'menu' || m.type === 'race') window.stuntsRun = m.type === 'race';   // (inside the game's race routine: qol.js, driving)
  if (m.type === 'restarted') window.stuntsRestarted = (window.stuntsRestarted || 0) + 1;   // (R got through: qol.js, restart)
  if (m.type === 'files') window.stockNames = new Set(m.names);
  if (m.type === 'font') { hud.def = m.def; hud.led = m.led; hud.slim = m.slim; window.stuntsShapes = m.shapes; }   // (shapes: the 3D pieces' files, trkrnd.js; slim: the narrow letters of the game's credits, for the Effects menu's longer lines, fx.js)
  if (m.type === 'hud') { hud.d = m; hud.at = performance.now(); }
};
// High-resolution 3D: the worker records what the original renderer was asked to draw each frame
// (scene) and the sky it drew (bg); the page draws the polygons with WebGL between the two.
// (no 3D graphics to be had, too old (WebGL 1 alone: the race was black), switched off or blocked: the 1990 picture, which needs none, and a word about it)
const NOGL = (() => { try { const c = document.createElement('canvas'), g = c.getContext('webgl2'); if (!g) return true; const x = g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); return false; } catch (_) { return true; } })();
const HIRES = !NOGL && !/[?&]lowres/.test(location.search);
const scene = new SharedArrayBuffer(StuntsHires.BYTES), bg = new SharedArrayBuffer(5 * 64000), world = new SharedArrayBuffer(StuntsHires.WBYTES);
const MODERN = !/[?&]classic/.test(location.search);   // ?classic: the original's look (painter's order, flat colours, its view distance)
const bgU8 = new Uint8Array(bg), sceneI = new Int32Array(scene);
const bgCanvas = document.getElementById('bg'), bgG = bgCanvas.getContext('2d'), glCanvas = document.getElementById('gl');
// the dashboard in widescreen: its rows carried out to the window's sides, each the colour of the cockpit's own edge
const sidesCanvas = document.getElementById('sides'), sidesG = sidesCanvas.getContext('2d');
const bgImg = bgG.createImageData(320, 200), bgPx = new Uint32Array(bgImg.data.buffer);
// ?tod=dusk / ?tod=night: a look at the time of day (a mockup: a colour grade over the 3D view, headlights at night)
{ const tod = (/[?&]tod=(dusk|night)/.exec(location.search) || [])[1];
  if (tod) {
    document.getElementById('gl').style.filter = tod === 'dusk' ? 'saturate(1.2) brightness(0.95)' : 'brightness(0.55) saturate(0.8) contrast(1.15)';
    const t = document.getElementById('tod'); t.hidden = false;
    t.style.background = tod === 'dusk' ? 'linear-gradient(180deg, rgba(255,140,80,0.0) 0%, rgba(255,150,80,0.45) 45%, rgba(170,80,120,0.5) 100%)' : 'linear-gradient(180deg, rgba(10,20,70,0.55) 0%, rgba(20,40,110,0.35) 50%, rgba(0,0,20,0.35) 100%)';
    t.style.mixBlendMode = tod === 'dusk' ? 'soft-light' : 'multiply';
  } }
// a phone (a touch screen and no mouse): the 3D view drawn at up to twice its page pixels, not a phone's three times (over
// twice the pixels to draw, for little more to see), and its far shadows from a smaller map (?full: as on a computer)
// (no mouse: nothing that can hover; some Android phones report a fine pointer with none connected, issue 27)
const FPS120 = /[?&]fps120\b/.test(location.search);
const PHONE = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-hover: hover)').matches && !/[?&]full\b/.test(location.search);
// ?lite: lighter still, the 3D view at most about 0.8 million pixels, no reflections or ambient occlusion (issue 37)
const LITE = /[?&]lite\b/.test(location.search);
const view = HIRES ? new HiresView(glCanvas, mem, pal, scene, StuntsCode.DSEG, StuntsCode.SYM, MODERN ? { world, bg, phone: PHONE, lite: LITE } : {}) : null;
const NOHUD = /[?&]nohud/.test(location.search);
const DASHM = ((/[?&]dash=(\w+)/.exec(location.search) || [])[1] || 'curve');   // (the widescreen dashboard: curve, the default; ?dash=flat the old flat colours)
// (?dash=curve: the cockpit goes on beside the game's picture in its own dots, cockpit.js: painted only when something in it is
// another than last time, a car, a window's width, the colours, the water)
let kept = null;   // (this car's dashboard as the game holds it in memory, or, where it can't be read there, as it first stood on the screen)
function cockpit(keyed) {
  const D = StuntsCode.DSEG << 4, G = D + StuntsCode.SYM.gameconfig, code = String.fromCharCode(mem[G], mem[G + 1], mem[G + 2], mem[G + 3]);
  const c = !keyed && kept && kept.code === code ? kept : StuntsCockpit.read(mem, StuntsCode.DSEG, StuntsCode.SYM, code, keyed); if (c) return kept = c;
  if (kept && kept.code === code) return kept;
  if (mem[D + StuntsCode.SYM.game_replay_mode]) return null;
  const now = StuntsCockpit.made(Int16Array.from(scr, v => v === StuntsHires.KEY ? -1 : v), '', code);
  return now.top < 190 && now.top > 60 ? kept = now : null;
}
// (is that dashboard on the screen? Its ends are looked at, over the rows no panel covers, and one is enough, the gear change's picture may stand over the other: in some replays the game leaves it out although it is switched on)
function dashSeen(C) { return C.top >= 150 || [0, 318].some(x0 => { let n = 0, ok = 0; for (let y = C.top; y < Math.min(150, C.top + 14); y++) for (let x = x0; x < x0 + 2; x++) { const c = C.pic[y * 320 + x]; if (c >= 0) { n++; if (scr[y * 320 + x] === c) ok++; } } return n > 0 && ok * 4 >= n * 3; }); }
function drawSides(C, solidUp) {
  const m = sidesCanvas.side, W = 320 + 2 * m, was = drawSides.was || {};
  if (sidesCanvas.width !== W || sidesCanvas.height !== 200 || !sidesCanvas.px) { sidesCanvas.width = W; sidesCanvas.height = 200; sidesCanvas.img = sidesG.createImageData(W, 200); sidesCanvas.px = new Uint32Array(sidesCanvas.img.data.buffer); was.C = null; }
  if (!C) { if (was.C !== 0) { sidesG.clearRect(0, 0, W, 200); drawSides.was = { C: 0 }; } return; }
  // (drowning: the water, a row for a row beside the picture, down to the door's ledge, and at the top up to the roof strip)
  let water = 0; const solid = new Uint32Array(200); for (let y = 0; y < C.top; y++) if (solidUp[y]) water = solid[y] = rgb[scr[y * 320]]; for (let y = C.top; y < 200; y++) solid[y] = water; for (let y = 0, w = solid[C.roof + 2]; y < C.roof + 2; y++) solid[y] = w;
  if (was.C === C && rgb.every((c, i) => c === was.rgb[i]) && solid.every((c, y) => c === was.solid[y])) return;
  drawSides.was = { C, solid, rgb: rgb.slice() };
  const sp = sidesCanvas.px, L = StuntsCockpit.side(C, rgb, false, m), R = StuntsCockpit.side(C, rgb, true, m); sp.fill(0);
  for (let y = 0; y < 200; y++) { const o = y * W;
    for (let u = 0; u < m; u++) { const l = L[u * 200 + y], r = R[u * 200 + y]; sp[o + m - 1 - u] = l < 0 ? solid[y] : rgb[l]; sp[o + m + 320 + u] = r < 0 ? solid[y] : rgb[r]; }
    for (let x = 0; x < 3; x++) { const l = C.pic[y * 320 + x], r = C.pic[y * 320 + 319 - x]; sp[o + m + x] = l < 0 ? solid[y] : rgb[l]; sp[o + m + 319 - x] = r < 0 ? solid[y] : rgb[r]; } }   // (on a little under the picture: no gap where they meet)
  sidesG.putImageData(sidesCanvas.img, 0, 0);
}
// The score screens (two raised grey panels, one above the other) in widescreen: carried out to the window's sides, on a canvas of their own behind the game's picture (#ends; the
// dashboard's stays as a race left it). The panels reach out, their edges at their new ends, and a band of the main menu's
// yellow and black stripes at each end of the window. Nothing of the game's art is
// kept for it: a few plain colours in rows and columns, and the stripes by a rule (stripeAt)
const endsCanvas = document.getElementById('ends'), endsG = endsCanvas.getContext('2d');
const BAND = 5, GREY = 0xFFAAAAAA, SHADE = 0xFF555555, WHITE = 0xFFFFFFFF, BLACK = 0xFF000000, YELLOW = 0xFF00C2CE, OLIVE = 0xFF008D9D, COAL = 0xFF383838;
// (a dot of the two panels, rows 0 to 99 and 101 to 199, l dots from their left end and r from their right: three of white
// above and to the left, two of shade below and to the right, cut at the corners)
function panelAt(l, r, y) {
  const t = y > 100 ? y - 101 : y, b = (y > 100 ? 98 : 99) - t;
  return y === 100 || b < 2 && l > b || r < 2 && t > r ? SHADE : l < 3 || t < 3 ? WHITE : GREY;
}
// (a dot of the stripes, x dots in from the window's left or right end: 11 rows of each, slanting down to the right, the two
// inner columns in the shadow, the corners cut as where the menu's four bands meet)
function stripeAt(x, y, right) {
  const e = Math.min(x, y, 199 - y), dark = y < x ? false : 199 - y < x || (y + (right ? x + 21 : 7 - x)) % 22 < 11;
  return e < 3 && e === x && (x === y || x === 199 - y) ? BLACK : e < 3 ? dark ? COAL : YELLOW : dark ? BLACK : OLIVE;
}
// Which of them is on the game's screen: 1 the panels, 2 the opponents' page on its desk, 3 the title, 4 the main menu, 5 the car showroom (all four: wide.js), 6 the Options screen, 0 none; the panels by their edges, dot by dot, all but a few (the
// mouse pointer's place may be half put back on them), and by what no pointer can hide at both ends: the line between
// them. drop: the panels' old ends, left out of the picture so that what goes on behind them
// shows
const PANEL_X = [0, 1, 2, 3, 317, 318, 319], ends = { at: 0, drop: [], drawn: '', pic: null };
function findEnds() {
  const at = (x, y) => rgb[scr[y * 320 + x]], all = (x0, x1, y0, y1, is) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (at(x, y) !== is(x, y)) return false; return true; };
  const most = (xs, is) => { let off = 0; for (const x of xs) for (let y = 0; y < 200; y++) if (at(x, y) !== is(x, y) && ++off > 100) return false; return true; };
  const panel = (x, y) => panelAt(x, 319 - x, y);
  const was = ends.at; ends.at = 0; ends.drop.length = 0;   // (was: the Options screen just left stands till the next one is drawn)
  if ((all(0, 2, 97, 103, panel) || all(317, 319, 97, 103, panel)) && most(PANEL_X, panel)) {
    ends.at = 1;
    for (const x of PANEL_X) if (x < 3 || x > 317) for (let y = 0; y < 200; y++)
      if (at(x, y) === panel(x, y)) ends.drop.push(y * 320 + x);
  } else if (StuntsWide.isDesk(i => scr[i])) {
    ends.at = 2;
  } else if ((sceneI[5] || was === 6) && (at(0, 0) & 0xFFFFFF) && all(0, 1, 0, 199, () => at(0, 0)) && all(318, 319, 0, 199, () => at(0, 0))) ends.at = 6;   // (the Options screen: one colour all round)
  else if ((ends.pic = StuntsWide.find(scr))) ends.at = ends.pic.kind === 'title' ? 3 : 4;
}
// (in the screen's own pixels across, its rows the game's 200 like the picture's in front, whose edges it goes on under: no
// seam at any size. Drawn once, and again only for another window. Where there is no room for the bands, the panels alone)
function drawEnds(kind) {
  const dpr = devicePixelRatio || 1, W = Math.round(fit.wide * dpr), u = fit.dot * dpr, b = fit.out / fit.dot >= BAND ? BAND : 0, sig = [kind, W, u, kind === 6 ? rgb[scr[0]] : ''].join();
  if (ends.drawn === sig) return; ends.drawn = sig;
  endsCanvas.width = W; endsCanvas.height = 200;
  const X = x => Math.round(x * u), fill = (c, x0, x1, y0, y1) => { endsG.fillStyle = 'rgb(' + [c & 255, c >> 8 & 255, c >> 16 & 255] + ')'; endsG.fillRect(x0, y0, x1 - x0, y1 - y0); };
  if (kind === 6) { fill(rgb[scr[0]], 0, W, 0, 200); return; }
  for (let y = 0; y < 200; y++) {
    fill(panelAt(99, 99, y), 0, W, y, y + 1);
    for (let x = 0; x < 3; x++) { fill(panelAt(x, 99, y), X(b + x), X(b + x + 1), y, y + 1); if (x < 2) fill(panelAt(99, x, y), W - X(b + x + 1), W - X(b + x), y, y + 1); }
    for (let x = 0; x < b; x++) { fill(stripeAt(x, y), X(x), X(x + 1), y, y + 1); fill(stripeAt(x, y, true), W - X(x + 1), W - X(x), y, y + 1); }
  }
}
// (the colour that shows at a dot: where it is see-through, what the game had there: Stunts 1.0's showroom is so all over)
const showing = i => scr[i] === StuntsHires.KEY && mk[i] ? bgU8[(sceneI[15] ? sceneI[15] - 1 : sceneI[0]) * 64000 + i] : scr[i];
// The title and the main menu: the whole picture, the game's own dots in its middle, drawn here as wide as the window, and the game's
// screen left clear in front of it (wide.js says which dot is what). The menu's striped frame stands at the window's own ends
function drawWide(again) {
  const m = sidesCanvas.side, dpr = devicePixelRatio || 1, W = Math.round(fit.wide * dpr), u = fit.dot * dpr, N = 320 + 2 * m, menu = ends.at === 4, room = ends.at === 5, sig = [ends.at, W, u].join();
  // (the showroom's sides are made from the picture's two ends: drawn again when those change, or a dot of the screen before it, still dissolving, stayed)
  if (room) { const n = ends.cloth || (ends.cloth = new Uint8Array(200 * 54)); let same = true; for (let y = 0, k = 0; y < 200; y++) for (let x = 0; x < 54; x++, k++) { const c = showing(y * 320 + (x < 51 ? x : 266 + x)); if (n[k] !== c) { n[k] = c; same = false; } } if (!same) ends.drawn = ''; }
  if ((again || room) && ends.drawn === sig && rgb.every((c, i) => c === ends.rgb[i])) return; ends.drawn = sig; ends.rgb = rgb.slice();
  const pic = ends.at === 2 ? StuntsWide.desk(scr, m) : room ? StuntsWide.show(scr.map((c, i) => showing(i)), m) : menu ? StuntsWide.menu(scr, m) : StuntsWide.title(scr, m, ends.pic), c = ends.grid || (ends.grid = document.createElement('canvas')), g2 = c.getContext('2d');
  if (c.width !== N || c.height !== 200) { c.width = N; c.height = 200; }
  const im = g2.createImageData(N, 200), q = new Uint32Array(im.data.buffer); for (let i = 0; i < q.length; i++) q[i] = rgb[pic[i]];
  if (room) for (let i = 0; i < 64000; i++) if (!StuntsWide.rim(i)) q[(i / 320 | 0) * N + m + i % 320] = 0;   // (its middle left open: the car's 3D view is behind this, the game's picture before it)
  if (menu) for (let y = 0; y < 200; y++) if (y < 5 || y > 194) for (let x = -m; x < 320 + m; x++) if (x < 5 || x > 314) q[y * N + m + x] = StuntsWide.band(x, y);
  g2.putImageData(im, 0, 0);
  if (endsCanvas.width !== W || endsCanvas.height !== 200) { endsCanvas.width = W; endsCanvas.height = 200; }
  endsG.clearRect(0, 0, W, 200); endsG.imageSmoothingEnabled = false; endsG.drawImage(c, (W - N * u) / 2, 0, N * u, 200);
  if (!menu) return;
  const X = x => Math.round(x * u), dot = (v, x0, x1, y) => { endsG.fillStyle = 'rgb(' + [v & 255, v >> 8 & 255, v >> 16 & 255] + ')'; endsG.fillRect(x0, y, x1 - x0, 1); };
  for (let y = 0; y < 200; y++) for (let x = 0; x < 5; x++) { dot(stripeAt(x, y), X(x), X(x + 1), y); dot(stripeAt(x, y, true), W - X(x + 1), W - X(x), y); }
}
const DASH_COLS = { ANSX: { l: 5, r: 243 }, AUDI: { l: 33, r: 317 }, COUN: { l: 46, r: 314 }, FGTO: { l: 10, r: 301 }, JAGU: { l: 68, r: 294 },
  LANC: { l: 32, r: 269 }, LM02: { l: 7, r: 316 }, P962: { l: 1, r: 318 }, PC04: { l: 0, r: 244 }, PMIN: { l: 0, r: 310 }, VETT: { l: 42, r: 318 } };
// H: HD mode or OG mode, the original's own pictures (the worker reads the shared flag; kept for next time)
const ogFlag = new SharedArrayBuffer(32), ogI = new Int32Array(ogFlag);   // ([0] the look (OG), [1] > 0 while the game reads typed text: a high-score name, a save name;
// [2] counts up when a race's standing picture is to be drawn once more, [3] 1: the original's explosion, the HD one off in the Effects menu (fx.js), [4]: the dashboard the Replay Menu left, [5..7]: its restart asked about first, see worker.js and qol.js)
const typing = () => Atomics.load(ogI, 1) > 0;
let OG_MODE = false; try { OG_MODE = localStorage.getItem('stunts-og') === '1'; } catch (_) {}
const LIGHT = /[?&]light\b/.test(location.search);   // (the realistic light, L: shelved; only with ?light)
if (view && LIGHT) try { view.giOn = localStorage.getItem('stunts-light') === '1'; } catch (_) { view.giOn = false; }   // (classic unless L turned it on)
Atomics.store(ogI, 0, OG_MODE ? 1 : 0);   // (no race clock and speed: recording)
Atomics.store(ogI, 3, window.stuntsFx && !stuntsFx.boom ? 1 : 0);
const DEBUG = /[?&]debug/.test(location.search);   // original renderer kept, shown half-transparent over the high-res one
if (DEBUG) canvas.style.opacity = 0.5;
// Sound: our own card playing the game's score (card-worklet.js), or the original AdLib driver (Sound Blaster FM) as it was:
// Sound card in the Effects menu (stuntsFx.card false), or ?adlib; the game runs its AdLib driver either way, so one can take over from the
// other at any time, and the AdLib does if the card can't play. ?pcspeaker or ?nosound for those
// (?mt32: the game's Roland MT-32 driver, played by an MT-32 emulator with your own ROMs (drop the two ROM files on the
// page once: qol.js); only with the ROMs kept in this browser and the MT-32's files in your copy of the game, else the
// AdLib as ever. Issue 13)
const MT_FILES = ['MT15.DRV', 'MT32.PLB', 'MTENG1.VCE', 'MTSKIDMS.VCE'];
const MT32 = stuntsBoot.mt32 && (!stuntsBoot.files || MT_FILES.every(n => stuntsBoot.files[n])) ? stuntsBoot.mt32 : null;
const SOUND = /[?&]nosound/.test(location.search) ? null : /[?&]pcspeaker/.test(location.search) ? 'pc' : MT32 && !/[?&]adlib\b/.test(location.search) ? 'mt' : 'ad';
const audio = SOUND === 'ad' || SOUND === 'mt' ? new SharedArrayBuffer(512 + 8192 * 16) : null;
const card = SOUND === 'ad' ? new SharedArrayBuffer(2048 + 4096 * 32) : null;   // (the score's ring: scorefeed.js, CARD_BYTES)
const args = SOUND === 'ad' ? ['/sad'] : SOUND === 'mt' ? ['/smt'] : SOUND ? [] : ['/ns'];
window.stuntsMt32 = { asked: /[?&]mt32\b/.test(location.search) || !!stuntsBoot.mt32, on: SOUND === 'mt', state: SOUND === 'mt' ? 'waiting' : 'off' };   // (for the page's note, qol.js, and for checking)
// the game's files (your copy, else the developer copy next to the page) and its code, from index.html
const startGame = gameFiles => (window.stockNames = new Set(Object.keys(gameFiles || {}).map(n => n.toUpperCase())), worker.postMessage(Object.assign(HIRES ? { memory, palette, keys, saved, scene, bg, world: MODERN ? world : null, keepOriginal: DEBUG } : { memory, palette, keys, saved }, { audio, card, args, prefs, inbox, mouse, gate: gate.buffer, gameFiles, code: stuntsBoot.code.url, og: ogFlag, holdCalc: +((/[?&]holdcalc=(\d+)/.exec(location.search) || [])[1] || 0) })));
// (the game is read and made ready at once, and starts when the page is: see stuntsGo below)
const gate = new Int32Array(new SharedArrayBuffer(4)), noLoad = !HIRES || /[?&]noload\b/.test(location.search); if (noLoad) gate[0] = 1;
startGame(stuntsBoot.files);
// The loading screen: what the HD view needs is made before the game shows, not behind its title, which stood still again and again for it on
// a first visit. The logo, and a bar in the style of the page's menus. Called by index.html when all the page's parts are in
window.stuntsGo = async () => {
  if (NOGL && window.qolSay) qolSay('No 3D graphics in this browser: the 1990 picture is shown. Switch on graphics acceleration in its settings.', 9000);
  const go = () => { Atomics.store(gate, 0, 1); Atomics.notify(gate, 0); }; if (noLoad || !view || Atomics.load(gate, 0)) return go();
  const cover = document.createElement('div'), pic = new Image(), a = StuntsUI.sheet(), C = StuntsUI.COL, N = 20; cover.id = 'loading'; cover.setAttribute('role', 'progressbar'); cover.setAttribute('aria-label', 'Loading');
  cover.style.cssText = 'position: fixed; inset: 0; z-index: 60; background: #000; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6vh; transition: opacity .25s'; pic.src = 'logo-hd.webp'; pic.alt = ''; pic.style.cssText = 'width: min(70vw, 560px); height: auto; aspect-ratio: 1006 / 252';   // (its shape before it is there, or the bar under it jumped down as it came)
  a.cv.style.cssText = 'position: static; display: block; transform: none; image-rendering: pixelated'; cover.append(pic, a.cv); document.body.appendChild(cover);
  // (the word under the bar is in the game's letters: from your copy at once, as the game sends them only half way through. The developer copy has to
  // wait for that, a second and a half at most, and shows logo, bar and word together)
  { const f = stuntsBoot.files; if (f && !hud.def) { hud.def = f['FONTDEF.FNT'] || null; hud.led = f['FONTLED.FNT']; hud.slim = f['FONTN.FNT']; } }
  let at = ''; const t0 = performance.now(), draw = far => {
    const ready = StuntsUI.ready(), up = ready || performance.now() - t0 > 1500, n = Math.min(N, Math.floor(far * N + 1e-6)), k = n + ' ' + ready + up; if (k === at) return; at = k; pic.style.visibility = a.cv.style.visibility = up ? '' : 'hidden'; cover.setAttribute('aria-valuenow', String(Math.round(far * 100)));
    const u = Math.max(1, Math.floor(Math.min(innerWidth * 0.7, 560) / 194 * 2) / 2); a.size(194, 40, u); a.button(0, 0, 194, 20); a.display({ x: 4, y: 4, w: 186, h: 12 }); a.text('Loading', 97, 27, C.yellow, StuntsUI.wide(), '#000', 'center');
    for (let i = 0; i < n; i++) { a.box(7 + i * 9, 7, 8, 6, C.greenDark); a.box(7 + i * 9, 7, 7, 5, C.greenLight); a.box(8 + i * 9, 8, 6, 4, C.green); }
  };
  draw(0); glCanvas.hidden = true; try { await StuntsSurprise.boot(view, draw); while (StuntsWide.warm()) await new Promise(ok => setTimeout(ok)); } catch (e) { console.error(e); }
  draw(1); go(); setTimeout(() => { cover.style.opacity = 0; setTimeout(() => cover.remove(), 260); }, 120);
};
// browsers start audio only after a key press or click
let actx = null;
// which of the two plays (window.stuntsCard, for the Effects menu and for checking): made when first wanted, then kept; the
// other one off the output. Taking over, it reads what stands (the chip's registers, or the channels' levels and engines)
const stuntsCard = window.stuntsCard = { on: false, error: card ? '' : 'not used', nodes: {}, loads: {},
  want() { let fx = null; try { fx = JSON.parse(localStorage.getItem('stunts-fx')); } catch (_) {} return !/[?&]adlib\b/.test(location.search) && (window.stuntsFx || fx || {}).card !== false; },
  fail(why) { if (this.error) return; this.error = String(why); console.error('sound card: ' + this.error + ' (the AdLib plays)'); if (actx) this.play(); },
  async node(k) {
    if (!this.nodes[k]) this.nodes[k] = (async () => { await actx.audioWorklet.addModule((k ? 'card-worklet.js' : 'opl-worklet.js') + '?v=__BUILD__'); return new AudioWorkletNode(actx, k ? 'stunts-card' : 'stunts-opl', { numberOfInputs: 0, outputChannelCount: [2] }); })();
    return this.nodes[k];
  },
  async play() {
    const k = !this.error && this.want() ? 1 : 0; let n;
    try { n = await this.node(k); } catch (e) { if (k) return this.fail(e && e.message || e); throw e; }
    if (k !== (!this.error && this.want() ? 1 : 0)) return;   // (changed again while it was loading: the later call sees to it)
    if (k) n.onprocessorerror = () => this.fail('it stopped');
    const old = window.stuntsAudioNode; if (old === n) return;
    if (old) { old.disconnect(); old.port.postMessage({ sab: null }); }   // (and told to rest: off the output it is still run, at its full cost)
    n.port.postMessage({ sab: k ? card : audio }); n.connect(actx.destination); this.on = !!k; window.stuntsAudioNode = n;
    if (window.qolAudio) qolAudio(n);
    const vol = /[?&]vol=([\d.]+)/.exec(location.search); if (vol) n.port.postMessage({ vol: +vol[1] });
    if (this.sync) this.sync();
  },
  // how much of its thread's time the one that plays takes, 0 to 1, for the performance log: the last three seconds rendered over again,
  // unheard, against the clock (a synthesiser has no clock of its own fine enough to time a turn by)
  async measure() {
    if (!actx || !window.stuntsAudioNode || this.timing) return; const k = this.on ? 1 : 0, s = 3; this.timing = true;
    try { const c = new OfflineAudioContext(2, actx.sampleRate * s, actx.sampleRate); await c.audioWorklet.addModule((k ? 'card-worklet.js' : 'opl-worklet.js') + '?v=__BUILD__');
      const from = performance.timeOrigin + performance.now() - s * 1000, n = new AudioWorkletNode(c, k ? 'stunts-card' : 'stunts-opl', { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { sab: k ? card : audio, back: from, offset: from } }); n.connect(c.destination);
      const a = performance.now(), b = await c.startRendering(); this.loads[k ? 'card' : 'adlib'] = (performance.now() - a) / 1000 / s; this.heard = b; } catch (e) { console.warn('sound, its cost: ' + (e && e.message)); }
    this.timing = false;
  } };
async function startAudio() {
  if (!audio || actx) { if (actx && actx.state !== 'running') actx.resume(); return; }
  actx = new AudioContext({ latencyHint: 'interactive' });
  if (SOUND === 'ad') {
    // (sync: how the events' times map to the synthesiser's clock, as below. And the game's AdLib told 2000 things, a few
    // seconds of music, with never a word for the card: something is wrong with it, whatever it is)
    const a0 = Atomics.load(new Int32Array(audio), 0);
    stuntsCard.sync = () => { const ts = actx.getOutputTimestamp(), n = window.stuntsAudioNode; if (n && ts.performanceTime) n.port.postMessage({ offset: performance.timeOrigin + ts.performanceTime - ts.contextTime * 1000 });
      if (stuntsCard.on && !Atomics.load(new Int32Array(card), 0) && Atomics.load(new Int32Array(audio), 0) - a0 > 2000) stuntsCard.fail('no score'); };
    if (card && Atomics.load(new Int32Array(card), 1)) stuntsCard.error = stuntsCard.error || 'no score';
    await stuntsCard.play(); setInterval(stuntsCard.sync, 1000); return;
  }
  await actx.audioWorklet.addModule('mt32-worklet.js?v=__BUILD__');
  const node = new AudioWorkletNode(actx, 'stunts-mt32', { numberOfInputs: 0, outputChannelCount: [2] });
  node.connect(actx.destination);
  node.port.postMessage({ sab: audio });
  if (SOUND === 'mt') {   // (the emulator and your two ROMs: handed to the synthesiser, which says whether it took them)
    node.port.onmessage = e => { stuntsMt32.state = e.data.ready ? 'playing' : 'failed: ' + e.data.error; if (e.data.error) console.error('MT-32: ' + e.data.error); };
    try { const r = await fetch('../vendor/mt32emu/mt32emu.wasm?v=__BUILD__'); if (!r.ok) throw new Error('the emulator is missing'); node.port.postMessage({ wasm: await r.arrayBuffer(), roms: [MT32.control, MT32.pcm] }); }
    catch (e) { stuntsMt32.state = 'failed: ' + e.message; console.error('MT-32: ' + e.message); }
  }
  window.stuntsAudioNode = node;
  if (window.qolAudio) qolAudio(node);   // (remembered volume, mute)
  const vol = /[?&]vol=([\d.]+)/.exec(location.search); if (vol) node.port.postMessage({ vol: +vol[1] });   // ?vol=0.1 .. 1
  // the worker stamps writes with epoch milliseconds; tell the synthesiser how they map to its clock
  const sync = () => { const ts = actx.getOutputTimestamp(); if (ts.performanceTime) node.port.postMessage({ offset: performance.timeOrigin + ts.performanceTime - ts.contextTime * 1000 }); };
  sync(); setInterval(sync, 1000);
}
addEventListener('pointerdown', startAudio);
// (a touch: the browser allows sound from the finger's lifting, not its press; pressed only, the sound stayed off on Android, issue 36)
addEventListener('pointerup', startAudio, true); addEventListener('touchend', startAudio, true);   // (capturing: the touch buttons keep their pointerup to themselves)
startAudio();   // (at once, if the browser allows sound before a key press or click; otherwise the first one starts it)

// PC scan codes (set 1); 0x100 marks keys sent with the E0 prefix
const SCAN = {
  Escape: 1, Digit1: 2, Digit2: 3, Digit3: 4, Digit4: 5, Digit5: 6, Digit6: 7, Digit7: 8, Digit8: 9, Digit9: 10, Digit0: 11, Minus: 12, Equal: 13, Backspace: 14,
  Tab: 15, KeyQ: 16, KeyW: 17, KeyE: 18, KeyR: 19, KeyT: 20, KeyY: 21, KeyU: 22, KeyI: 23, KeyO: 24, KeyP: 25, BracketLeft: 26, BracketRight: 27, Enter: 28,
  ControlLeft: 29, KeyA: 30, KeyS: 31, KeyD: 32, KeyF: 33, KeyG: 34, KeyH: 35, KeyJ: 36, KeyK: 37, KeyL: 38, Semicolon: 39, Quote: 40, Backquote: 41,
  ShiftLeft: 42, Backslash: 43, KeyZ: 44, KeyX: 45, KeyC: 46, KeyV: 47, KeyB: 48, KeyN: 49, KeyM: 50, Comma: 51, Period: 52, Slash: 53, ShiftRight: 54,
  NumpadMultiply: 55, AltLeft: 56, Space: 57, CapsLock: 58, F1: 59, F2: 60, F3: 61, F4: 62, F5: 63, F6: 64, F7: 65, F8: 66, F9: 67, F10: 68,
  Numpad7: 71, Numpad8: 72, Numpad9: 73, NumpadSubtract: 74, Numpad4: 75, Numpad5: 76, Numpad6: 77, NumpadAdd: 78, Numpad1: 79, Numpad2: 80, Numpad3: 81, Numpad0: 82, NumpadDecimal: 83,
  ArrowUp: 0x148, ArrowLeft: 0x14B, ArrowRight: 0x14D, ArrowDown: 0x150, Home: 0x147, End: 0x14F, PageUp: 0x149, PageDown: 0x151, Insert: 0x152, Delete: 0x153,
  NumpadEnter: 0x11C, ControlRight: 0x11D, AltRight: 0x138, NumpadDivide: 0x135,
};
function key(e, down) {
  if (document.getElementById('setup')) return;   // (the welcome screen: its keys are its own, none reach the game)
  if (document.querySelector('#trkio[open], #trkrnd[open]')) return;   // (the track import / export box: typing there)
  if (down && (e.metaKey || e.ctrlKey && /^(KeyR|Minus|Equal|Digit0|NumpadAdd|NumpadSubtract|Numpad0)$/.test(e.code) || e.code === 'F5' && !window.stuntsEditor)) return;   // (the browser's own: load again, larger, smaller)
  if (down) startAudio(); if (down && e.code === 'KeyD') frame.dashKey = performance.now();   // (the dashboard: yours, see frame)
  if (window.qolKey && qolKey(e, down)) return;   // the page's own keys (qol.js)
  if (window.stuntsFilebox === 'save' && /^[\/\\:]$/.test(e.key)) { e.preventDefault(); return; }   // (no name of a file's in DOS, where they part folders: what came before one was lost)
  if (!typing() && e.code === 'KeyG' && !e.ctrlKey && !e.altKey && HIRES && view && view.ghostAvail && mem[(StuntsCode.DSEG << 4) + StuntsCode.SYM.game_replay_mode] === 0) {   // (G: the ghost car on or off, when there is one, not in a replay; no key of the game's in a race)
    e.preventDefault();
    if (down && !e.repeat) { view.ghostOn = !view.ghostOn; hud.drawn = null; try { localStorage.setItem('stunts-ghost-on', view.ghostOn ? '1' : '0'); } catch (_) {} }
    return;
  }
  if (!typing() && e.code === 'KeyL' && LIGHT && HIRES && view && !OG_MODE) {   // (L: the baked light on or off, in the HD look; no key of the game's in a race)
    e.preventDefault();
    if (down && !e.repeat) { view.giOn = !view.giOn; hud.drawn = null; try { localStorage.setItem('stunts-light', view.giOn ? '1' : '0'); } catch (_) {} }
    return;
  }
  // (V: 3D for glasses in the HD race, issue 18: off, red and cyan, side by side; no key of the game's in a race. Side by
  // side: the race display drawn into each half too, squeezed as the picture is)
  if (!typing() && e.code === 'KeyV' && HIRES && view && !OG_MODE && view.raceView) {
    e.preventDefault();
    if (down && !e.repeat) { window.stuntsStereo = ((window.stuntsStereo | 0) + 1) % 3; hud.drawn = null; try { localStorage.setItem('stunts-stereo', String(window.stuntsStereo)); } catch (_) {} }
    return;
  }
  if (!typing() && e.code === 'KeyH' && HIRES) {   // (H: no key of the game's)
    e.preventDefault();
    if (window.stuntsBox && view && view.raceView && !window.stuntsPaused && !ends.at) return;   // (the Replay Menu or a question up over the race: the picture drawn again would wipe it off)
    if (down && !e.repeat) { OG_MODE = !OG_MODE; Atomics.store(ogI, 0, OG_MODE ? 1 : 0); try { localStorage.setItem('stunts-og', OG_MODE ? '1' : '0'); } catch (_) {} hud.drawn = null; }   // (a race's standing picture is drawn again by the worker)
    return;
  }
  const sc = SCAN[e.code];
  if (sc == null) return;
  e.preventDefault();
  const driving = view && view.raceView && !ends.at && !typing() && !window.stuntsFilebox && !window.stuntsBox;
  if (down && e.repeat && (driving || !/^(Arrow|Backspace)/.test(e.code) && e.code !== 'Delete')) return;   // (in a race the game asks which keys are down; in its menus, the editor and a name, a held arrow or Backspace goes on, as a PC's keyboard had it)
  const ascii = e.key.length === 1 ? e.key.charCodeAt(0) & 0xFF : { Enter: 13, Escape: 27, Backspace: 8, Tab: 9 }[e.key] || 0;
  const wr = Atomics.load(k, 0);
  k[2 + wr] = (sc & 0xFFFF) | (down ? 1 << 16 : 0) | (ascii << 17);
  Atomics.store(k, 0, (wr + 1) & 1023);
}
addEventListener('keydown', e => key(e, true));
addEventListener('keyup', e => key(e, false));

// 320x200 shown at 4:3; the 3D view (modern) as wide as the window, the original screen centred over it
const WIDE = MODERN && !/[?&]narrow/.test(location.search);
// (?full, or Full resolution in the Effects menu, fx.js)
const fullRes = () => /[?&]full\b/.test(location.search) || !!(window.stuntsFx && stuntsFx.full);
const res = { k: (() => { try { const v = +localStorage.getItem('stunts-res'); return v > 0.05 && v <= 4 ? v : 1; } catch (_) { return 1; } })(),
  disp: 16.7, rawAt: 0, n: 0, late: 0, since: 0, upAt: 0, slow: 0, bad: 0, hold: 0, poor: 0, wait: 0, even: 0, raw: 40,
  fast: (() => { try { return localStorage.getItem('stunts-fast') !== '0'; } catch (_) { return true; } })(), fastAt: 0, fastHold: 0, from: 0, sizeAt: 0, overAt: 0, top: 0, lag: 9 };   // (fast: every refresh of a fast screen drawn, see resTick)   // (from: when pictures count again; hold, wait, fastHold: how long until a size, a size over 1 and every refresh are tried again, see again; sizeAt, overAt: when the size was last raised, up to 1 and over it, 0 once it is given up; bad: the size over 1 last found too much; top, lag: see sharpen)
function fit() {
  const s = Math.min(innerWidth / 320, innerHeight / 240), gw = WIDE ? Math.max(320 * s, innerWidth) : 320 * s;   // (as wide as the window, 32:9 too)
  for (const c of [canvas, bgCanvas]) { c.style.width = 320 * s + 'px'; c.style.height = 240 * s + 'px'; }
  glCanvas.style.width = gw + 'px'; glCanvas.style.height = 240 * s + 'px';
  sidesCanvas.side = Math.ceil((gw / s - 320) / 2 - 1e-6);   // (the whole dots beside the picture: the dashboard's sides on the picture's own grid, the last dot cut by the window)
  endsCanvas.style.width = gw + 'px'; sidesCanvas.style.width = (DASHM === 'curve' ? (320 + 2 * sidesCanvas.side) * s : gw) + 'px'; endsCanvas.style.height = sidesCanvas.style.height = 240 * s + 'px';
  fit.dot = s; fit.wide = gw; fit.out = (gw - 320 * s) / 2;   // (a dot of the game's, the window's width and the room beside the picture, for drawEnds)
  const hc = document.getElementById('hud'), dpr = devicePixelRatio || 1;
  hc.style.width = gw + 'px'; hc.style.height = 240 * s + 'px';
  // (its size in the screen's own pixels, kept on it; the plates in it, racehud.js, made anew only for another one)
  { const w = Math.round(gw * dpr), h = Math.round(240 * s * dpr); if (hc.width !== w || hc.height !== h) { hc.width = w; hc.height = h; hud.drawn = null; } }
  // (the 3D view at most about 5.2 million pixels (2880x1800's worth), times the share the graphics chip keeps up with (res.k,
  // below: lowered while pictures come late, raised again when they're on time), never under about half a million; the menus
  // and text stay at the screen's own; ?full: every pixel, always; ?lite: at most about 0.6 million; issue 37)
  const px = Math.round(gw) * Math.round(240 * s), full = fullRes();
  const cap = full ? dpr : Math.min(dpr, Math.sqrt((LITE ? 0.6e6 : 5.2e6) / px)), floor = Math.min(cap, Math.sqrt(0.5e6 / px));
  // (over 1: a screen with more pixels than that, and a chip with room to spare, see sharpen; never past the screen's own)
  res.kmin = Math.min(1, floor / cap); res.kmax = LITE || PHONE ? 1 : dpr / cap; res.k = Math.min(res.kmax, Math.max(res.k, res.kmin));
  if (res.px !== px) { res.px = px; res.bad = res.top = res.hold = res.wait = 0; res.sizeAt = res.overAt = res.upAt; res.room = []; }   // (another window: nothing known of it yet)
  if (view) view.resize(Math.round(gw), Math.round(240 * s), full ? cap : Math.max(floor, cap * res.k), gw / (320 * s));
  res.from = performance.now() + 400;   // (a new size: a long gap and what was still waiting for the chip; not held against it)
}
// The race display: small instruments in the corners of the picture (racehud.js draws them; drawHud, below, reads the numbers).
// Its letters, and the page's menus', are the game's own (FONTDEF.FNT and others). The worker leaves the game's clock out
// (hires-capture.js, opts.hud). A font: character offsets (words from 0x16); glyphs of 8 rows of bits, each
// with its width in a byte first, or all of the width in the header (word 8) and no such byte.
const hud = { def: null, led: null, d: null, at: 0, drawn: null };
try { window.stuntsStereo = +localStorage.getItem('stunts-stereo') || 0; } catch (_) { window.stuntsStereo = 0; }   // (V, see the keys)
function hudFont() { return hud.def; }   // (for qol.js, which has a hud of its own)
function hudText(c, f, str, x, y, u, align, alpha, gap = 0, rgb = '255,255,255', shadow = true) {
  const fixed = f[0x10] | f[0x11] << 8;
  const glyph = ch => { const o = f[0x16 + 2 * ch.charCodeAt(0)] | f[0x17 + 2 * ch.charCodeAt(0)] << 8; return o ? (fixed ? { w: fixed, at: o } : { w: f[o], at: o + 1 }) : null; };
  let w = 0; for (const ch of str) { const gl = glyph(ch); w += (gl ? gl.w : 4) + gap; }
  w -= fixed ? 1 + gap : 2;   // (the blank column at a glyph's right: trimmed off the end so the text aligns)
  const px = Math.round(align === 'right' ? x - w * u : align === 'center' ? x - w * u / 2 : x);
  // (the shadow: an extrusion, every step from the letter down and right filled, so the diagonals are drawn)
  const sd = Math.max(1, Math.round(u * 1.5)), layers = [];
  if (shadow) for (let k = sd; k >= 1; k--) layers.push([k, 'rgba(0,0,0,' + alpha + ')']);
  layers.push([0, 'rgba(' + rgb + ',' + alpha + ')']);
  for (const [dx, col] of layers) {
    c.fillStyle = col; let cx = px + dx;
    for (const ch of str) {
      const gl = glyph(ch); if (!gl) { cx += (4 + gap) * u; continue; }
      const nb = (gl.w + 7) >> 3;
      // (u need not be a whole number: each dot's edges are rounded to the screen's pixels, so the text scales smoothly and stays crisp)
      for (let r = 0; r < 8; r++) for (let b = 0; b < gl.w; b++) if (f[gl.at + r * nb + (b >> 3)] & (0x80 >> (b & 7))) {
        const x0 = Math.round(cx + b * u), y0 = Math.round(y - (8 - r) * u + dx);
        c.fillRect(x0, y0, Math.max(1, Math.round(cx + (b + 1) * u) - x0), Math.max(1, Math.round(y - (7 - r) * u + dx) - y0));
      }
      cx += (gl.w + gap) * u;
    }
  }
  return w * u;
}
function drawHud(t, race, shown) {
  // the numbers come from the game's memory every frame, so the display is up from the first frame of the race (the game
  // draws its clock only once the throttle is first pressed); not while 3D frames have stopped (a menu over the race), with
  // the dashboard, or in a replay (which keep the game's own)
  const D = StuntsCode.DSEG << 4, Sy = StuntsCode.SYM, hc = document.getElementById('hud');
  const stands = mem[D + Sy.game_replay_mode] === 2 && !!mem[D + Sy.is_in_replay];   // (a replay that is stopped, not one that plays)
  const live = !!(race && hud.def && view && !window.stuntsPaused && !stands && t - (view.lastFrame || 0) < 300);   // (nor paused, its picture drawn once more in the other look; nor a stopped replay's, drawn once more as its menu closes: the keys' plate blinked)
  if (live) hud.menuAt = 0;
  const on = live && !mem[D + Sy.dashb_toggle] && !mem[D + Sy.game_replay_mode];
  const lit = LIGHT && !OG_MODE && view && view.giAvail !== false, LI = lit && ['KeyL', 'L', 'Lighting', view.giOn ? 'Realistic' : 'Classic', 'Lighting', 'scene'];
  const HD = ['KeyH', 'H', 'HD mode', OG_MODE ? 'Off' : 'On', OG_MODE ? 'Off' : 'On', 'hd'], FX = !OG_MODE && document.getElementById('fxbtn') && ['KeyE', 'E', 'Effects', '', 'Effects', 'looks'];   // (the Effects menu, fx.js)
  if (!live) {
    // outside a race: the look's key only while the HD picture is on screen (car select, the track menu's overview, a
    // paused race), where pressing it changes what is seen; the version on every menu, in OG mode too (issue 35)
    if (!hud.def || !view || document.getElementById('setup') || !shown && view.raceView && t - (view.lastFrame || 0) < 300 && hud.drawn !== 'menu') { StuntsRace.hide(hc); hud.menuAt = 0; return; }   // (nor over an OG race)
    // (only once that screen has stood a moment: leaving a race for the main menu, the last 3D picture stays on screen a
    // few frames, and the settings line flashed up over it)
    if (!hud.menuAt) hud.menuAt = t;
    if (t - hud.menuAt < 60 && !(stands && shown)) { StuntsRace.hide(hc); return; }   // (about a game frame: long enough for the last race picture to go)
    hc.hidden = false;
    // (the version, bottom left: the newest in the changelog, and the site's build; not on the title in widescreen, where the fire burns on)
    // (not where it would lie on the replay's panel: a phone upright)
    let ver = window.StuntsSetup && StuntsSetup.version && !(view.raceView && mem[D + Sy.game_replay_mode] && hc.width < hc.height * 1.6) ? 'V' + StuntsSetup.version + (/^[0-9a-f]+$/.test(self.stuntsBuild) ? ' ' + self.stuntsBuild.slice(0, 6).toUpperCase() : '') : '';
    const back = OG_MODE && view.raceView && (mem[D + Sy.game_replay_mode] || window.stuntsPaused) && window.qolTouch && qolTouch.used();   // (the original's look over a stopped replay or a paused race: a finger has no H to come back with)
    const grey = !endsCanvas.hidden && (ends.at === 1 || ends.at === 5), dot = fit.dot * (devicePixelRatio || 1), clear = Math.round(Math.max(hc.height * .032, ((fit.out >= BAND * fit.dot ? BAND : 0) + 5) * dot));   // (the version's place, from the left: one for all the screens, clear of the score screens' striped edge, which reaches furthest in)
    // (the build left out where all of it does not fit beside the picture: a 16:10 window. On every screen alike)
    if (ver && clear + StuntsUI.long(ver, StuntsUI.slim()) * StuntsRace.dot(hc) > fit.out * (devicePixelRatio || 1)) ver = ver.split(' ')[0];
    // (nor where it would reach the game's left-hand button, 16 dots in at the least: a 4:3 or an upright window. The main menu, known by its striped edge, has none there. A space, not nothing: the words of the screen before go)
    // (on the panels carried out the first button begins further out: not there either, rather than in another place)
    const tip = clear + StuntsUI.long(ver, StuntsUI.slim()) * StuntsRace.dot(hc), far = grey ? tip > fit.out * (devicePixelRatio || 1) + 4 * dot : tip > fit.out * (devicePixelRatio || 1) + 16 * dot && [20, 60, 100, 140, 180].filter(y => rgb[scr[y * 320]] === stripeAt(0, y)).length < 4;
    StuntsRace.menu(hc, { ver: far || ends.at === 3 && !OG_MODE && fit.out > 1 ? ' ' : ver, clear, keys: shown ? [HD, LI, FX].filter(Boolean) : back ? [HD] : [], race: !!(window.qolRewind && qolRewind.held) });   // (race: wound back just now, a pad's buttons still those of a race)
    return;
  }
  const rw = a => mem[a] | mem[a + 1] << 8;
  const VO = StuntsOff(StuntsCode);   // (issue 10: where another version has these fields; hires-capture.js)
  const d = { frame: rw(D + Sy.state + 320), fps: (Sy.framespersec != null && rw(D + Sy.framespersec)) || 20, mph: Math.round(rw(D + Sy.state + 0x152 + VO.cs(0x2C)) / 256), cam: mem[D + Sy.cameramode] };
  const secs = d.frame / d.fps, mm = Math.floor(secs / 60), ss = secs - mm * 60;
  if (!on) { StuntsRace.hide(hc); return; }
  const str = (a, n) => { let s = ''; for (let i = 0; i < n && mem[D + a + i]; i++) s += String.fromCharCode(mem[D + a + i]); return s; };
  const track = str(Sy.gameconfig + 13, 9).toUpperCase(), gear = mem[D + Sy.state + 0x152 + VO.cs(0xBE)];
  // the track's record from its high score file (7 records of 52 bytes, the time at +0x32 in frames; 0xFFFF: none), shown
  // as the game shows times, m:ss.ss. The file, not the game's table in memory: the game reads that only for the results
  // after a race, so in a race it still held another track's, or nothing yet
  let bestF = 0xFFFF; {
    const hf = saved[track + '.HIG'] || (window.stuntsBoot && stuntsBoot.files && stuntsBoot.files[track + '.HIG']);
    if (hf && hf.length >= 364) for (let i = 0; i < 7; i++) { const f = hf[i * 52 + 0x32] | hf[i * 52 + 0x33] << 8; if (f && f < bestF) bestF = f; }
  }
  const bs = bestF === 0xFFFF ? null : bestF / 20, best = bs == null ? '-:--.--' : Math.floor(bs / 60) + ':' + (bs % 60 < 10 ? '0' : '') + (bs % 60).toFixed(2);
  // the game's own "Wrong Way" (state+0x45D = 3, set whenever you drive against the track) is drawn by the game only in the
  // in-car view; in the others the page shows it, flashing
  const wrong = mem[D + Sy.state + VO.gs(0x45D)] === 3 && d.cam !== 0;
  // the revs, between standing still and the engine's most, as the dashboard's needle has them (the car's own figures, its
  // resource's first words: gears, .., idle at 6, the automatic's change up at 10, the most at 12)
  const eng = Sy.simd_player == null ? 0 : D + Sy.simd_player, most = eng && rw(eng + 12), revs = most ? rw(D + Sy.state + 0x152 + VO.cs(0x22)) / most : null;
  const st3 = window.stuntsStereo | 0, CAMS = ['In car', 'High', 'Chase', 'TV'];
  hc.hidden = false;
  StuntsRace.race(hc, { t, secs, time: mm + ':' + (ss < 10 ? '0' : '') + ss.toFixed(2), rec: best, mph: d.mph, gear, gears: eng && mem[eng] >= 1 && mem[eng] <= 6 ? mem[eng] : 5, revs, top: most ? rw(eng + 10) / most : 1, track, wrong,
    back: window.qolRewind ? qolRewind.secs : 0,   // (seconds rewound with Q in this race, qol.js: the race marked)
    keys: [CAMS[d.cam] && ['KeyC', 'C', 'Camera', CAMS[d.cam]], HD, LI, FX, view.ghostAvail && ['KeyG', 'G', 'Ghost', view.ghostOn ? 'On' : 'Off'], !OG_MODE && st3 && ['KeyV', 'V', '3D', st3 === 2 ? 'Side by side' : 'Red cyan']].filter(Boolean) });
}
let fitAt = devicePixelRatio; addEventListener('resize', fit); fit();

// the car select: the turntable round the car is opened up (the picture moved to the layer below the 3D view),
// so the 3D view's shadow under the car shows there, drawn at full resolution (S: the shadow's centre c and
// half-axes a, b in the 320x200 frame; only the turntable's dark grey top)
function openStage(S) {
  const [cx, cy] = S.c, [ax, ay] = S.a, [bx, by] = S.b, det = ax * by - ay * bx;
  if (Math.abs(det) < 1) return false;
  const ex = Math.abs(ax) + Math.abs(bx) + 2, ey = Math.abs(ay) + Math.abs(by) + 2;
  const x0 = Math.max(0, Math.floor(cx - ex)), x1 = Math.min(319, Math.ceil(cx + ex)), y0 = Math.max(0, Math.floor(cy - ey)), y1 = Math.min(199, Math.ceil(cy + ey));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * 320 + x, p = px[i]; if (!p) continue;
    const R = p & 255, G = (p >> 8) & 255, Bb = (p >> 16) & 255; if (Math.abs(R - G) > 10 || Math.abs(G - Bb) > 10 || R > 130) continue;
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy, s = (dx * by - dy * bx) / det, u = (ax * dy - ay * dx) / det;
    if (s * s + u * u > 1.15) continue;
    bgPx[i] = p; px[i] = 0;
  }
  return true;
}
const scr = new Uint8Array(64000), mk = new Uint8Array(64000), ogView = new Uint8Array(64000);
// The screen while it is in the middle of something (the worker says so in the header's slots, hires-capture.js): the game's own change of
// screen, dissolving one into the next in scattered dots (in the HD look alone: the original keeps it), a race whose car is not on the line yet,
// a standing picture drawn again. The last whole screen is held till it is done, three seconds at most
const rawNow = new Uint8Array(64000);
let heldSince = 0;
const unfinished = () => !!(Atomics.load(sceneI, 3) || Atomics.load(sceneI, 4) || !OG_MODE && Atomics.load(sceneI, 2));
// The game draws its mouse pointer into the screen itself, and takes it off (mouse_draw_opaque, mouse_isdirty 0)
// while it draws under it, putting it back after (mouse_draw_transparent, 1). The screen is copied at the display's
// rate, often in between; and in the picture it can't leave the 4:3 nor lie over the 3D view without cutting it. So it is
// taken off the copy here, by what the game kept of what was under it, and the page draws it itself, over everything (arrow.js)
const drivingNow = () => !!(view && view.raceView) && !ends.at && !mem[(StuntsCode.DSEG << 4) + StuntsCode.SYM.game_replay_mode];   // (a replay is a race view too, but with the pointer in use; so are the score screens after a race)
function pointerOff(px, t) {
  const D = StuntsCode.DSEG << 4, S = StuntsCode.SYM, w16 = a => mem[a] | mem[a + 1] << 8, s16 = v => v << 16 >> 16;
  const far = a => ((w16(a + 2) << 4) + w16(a)) & 0xFFFFF;   // (a far pointer in memory, as an address)
  const shape = sp => { const b = far(far(D + S[sp])), w = w16(b), h = w16(b + 2); return w && h && w <= 64 && h <= 64 ? { b, w, h } : null; };   // (the sprite's bitmap: width, height, ..., x and y at 8 and 10, pixels from byte 16)
  const racing = drivingNow() && !window.stuntsPaused && t - (view.lastFrame || 0) < 300, on = !!mem[D + S.kbormouse] && !!mem[D + S.mouse_isdirty] && !racing;
  if (mem[D + S.mouse_isdirty] && !racing) {   // (also when a key has just taken over from the mouse: the game's own stayed on the screen, beside the page's)
    const u = shape('mouseunkspriteptr');
    if (u) for (let y = 0, X = s16(w16(u.b + 8)), Y = s16(w16(u.b + 10)); y < u.h; y++) {
      const sy = Y + y; if (sy < 0 || sy >= 200) continue;
      for (let x = 0; x < u.w; x++) { const sx = X + x; if (sx >= 0 && sx < 320) px[sy * 320 + sx] = mem[u.b + 16 + y * u.w + x]; }
    }
  }
  const m = shape('mmouspriteptr'), a = shape('smouspriteptr'), n = m && a && m.w === a.w && m.h === a.h ? m.w * m.h : 0;
  StuntsArrow.tick(t, n ? { w: m.w, h: m.h, mask: mem.subarray(m.b + 16, m.b + 16 + n), art: mem.subarray(a.b + 16, a.b + 16 + n) } : null, on, racing, rgb, fit.dot);
}
// The 3D view's resolution, to what the graphics chip keeps up with: in a race, the pictures that came late (over 1.4 times the
// screen's interval apart) counted each second; a tenth or more late, 15% fewer pixels' worth; none late for 2 seconds, 15% more,
// up to the cap (fit). Kept from race to race and visit to visit (a laptop on battery starts where it settled; issue 37)
// A sharper picture where there is room for one: the 3D view is held to 5.2 million pixels, whatever draws it, and a large Retina or 4K
// screen has three to five times that, so the view was stretched over it, on a strong chip with most of its time to spare. The chip's
// own clock says how much (hires-view.js, one picture in 21 timed): the size is set, in one step, to what takes three fifths of the
// time there is between pictures, and left alone unless that comes out a good deal different. No clock (Safari): as it was
// (that clock adds up the parts of a picture, and some chips work on several at once: on an M4 Max the sum said twice the time there
// was, with every picture on time. So it alone takes nothing away: pictures must have come late too, two or more in most of the five
// seconds measured, and then no more than a fifth goes at a time. And where it leaves no room but nothing at all is late, a quarter more
// is tried, if the sum stays near what that chip did on time; up to a size that came late before only if it had lasted)
// (the true sign of room is how soon the chip's answers come: with some to spare they are there by the next picture, with none it takes
// two, though every picture is still on time. So nothing is added unless seven in ten were there by the next one. A chip whose answers
// never came that soon, the driver holding them back, goes by its sum alone. Three pictures or more behind, two more than its best, is
// a queue: see resTick)
function sharpen(t) {
  const p = view && view.prof && view.prof.stats; if (view) view.timeSome = res.kmax > 1.05 && !fullRes();
  if (!(res.kmax > 1.05) || !p || !p.gpu || p === res.seen || (window.stuntsFx && stuntsFx.auto === false)) return false;
  res.seen = p; if (p.from < res.from) return false;   // (measured in part before the 3D view was back, or at another size)
  const sh = (p.gpu.find(x => x[0] === 'shadows') || [0, 0])[1], rest = p.gpuAll - sh; if (!(rest > 0.05)) return false;
  (res.room = res.room || []).push([sh, rest / (res.k * res.k), res.late, p.soon]); if (res.room.length < 5) return false;
  const mid = i => res.room.map(x => x[i]).sort((a, b) => a - b)[res.room.length >> 1], s0 = mid(0), r1 = mid(1), some = mid(2), calm = !res.room.some(x => x[2]), soon = res.room.reduce((a, x) => a + x[3], 0) >= res.room.length * 0.7; res.room = [];
  const gap = res.disp < 10 && !(res.fast || FPS120) ? 2 * res.disp : res.disp, up = Math.min(res.kmax, res.top > res.k && t - res.upAt > res.wait && s0 + r1 * res.top * res.top < gap * 2.5 ? res.top : res.k * 1.25);   // (top: the size that had lasted before a bad spell, gone back to in one step)
  let to = Math.max(1, Math.min(res.kmax, res.bad > 1 ? t - res.upAt < res.wait ? res.bad * 0.9 : up : 9, Math.sqrt(Math.max(0, gap * 0.6 - s0) / r1)));
  if (to < res.k * 1.15 && calm && soon && gap === res.disp && t - res.upAt > 10000 && (!res.bad || up < res.bad * 0.97 || up <= res.top && t - res.upAt > res.wait) && s0 + r1 * up * up < gap * 2.5) to = up;
  if (res.k < 1 || to === res.k || to > res.k * 0.8 && to < Math.min(res.k * 1.15, res.kmax * 0.99)) return false;
  if (to < res.k) { if (some > 1) less(t); return some > 1; }
  if (gap > res.disp && res.fastHold < 60000 && !(window.stuntsFx && stuntsFx.fast === false)) return false;   // (nor before every refresh is back, where that is near: it is worth more)
  res.k = to; res.upAt = res.overAt = t; return true;
}
// (how long until what came late is tried again, be it every refresh, a size or a size over 1: ten seconds, if it had held for a while (20 s) and
// nothing went wrong before, or if it had held for five minutes: another program, a hot day, and it comes back. Else three times as long as the time
// before, and three times as long as it had held (but no more than nine times the wait before: two spells in one evening are not a lap): a heavy
// place in every lap, however long the lap, is soon left alone, and so is a chip truly too slow)
const again = (last, held, least, most) => held > 300000 || !last && held > 20000 ? 10000 : Math.min(most, Math.max(least, last * 3, Math.min(held * 3, last * 9)));
// (a size over 1 given up, in one step or several; what had not lasted, or fails again, is not gone back to for four minutes or more)
function less(t) {
  const held = t - res.upAt;
  if (res.overAt || held > 20000) res.wait = again(res.top ? res.wait : 0, held, 240000, 960000);
  if (held > 20000) res.top = res.k;
  res.overAt = 0;
  res.bad = res.k; res.k = Math.max(1, res.k * 0.8); res.room = []; res.upAt = t;
}
const keepRes = () => { try { localStorage.setItem('stunts-res', res.k.toFixed(3)); } catch (_) {} };
function resTick(t, drew, racing) {
  const raw = t - res.rawAt; res.rawAt = t;
  // (the screen's interval, leaning to the short gaps: late pictures must not pass for a slower screen. A gap half as long again or more is
  // believed when 480 have come without a shorter one, the window moved to another screen, and the shortest of them is; none while late pictures
  // are being counted)
  if (raw < res.disp * 1.4) { res.even = 0; res.raw = 40; } else if (raw < 40) { res.even++; res.raw = Math.min(res.raw, raw); }
  if (raw > 2 && raw < 40) res.disp = raw < res.disp ? res.disp * 0.8 + raw * 0.2 : res.poor >= 1 ? res.disp : raw < res.disp * 1.4 ? res.disp + (raw - res.disp) * 0.002 : res.even > 480 ? res.raw : res.disp;
  if (!racing || res.still) { res.poor = 0; res.from = t + 400; }   // (still: the speed test, perflog.js, holds everything as it is)
  if (t < res.from) { res.n = res.late = res.drawAt = 0; res.since = t; return; }
  if (!drew) return;   // (a refresh passed over: nothing to count. It began the second anew, so on a fast screen, every other one passed over, none ever ended, and nothing here was ever lowered)
  if (!res.upAt) res.upAt = res.sizeAt = res.overAt = t;
  if (!res.fastAt) { res.fastAt = t; res.fastHold = res.fast ? 0 : 10000; }   // (a new visit, or the switch in the Effects menu)
  const quick = res.disp < 10 && !FPS120, want = quick && !res.fast ? 2 * res.disp : res.disp, gap = t - (res.drawAt || t); res.drawAt = t;
  if (gap > 0 && gap < 2000) { res.n++; if (gap > want * 1.4) res.late++; }
  // (a queue: for a whole second the chip's answers came two pictures later than at its best, or more (15 ms at least). The pictures still come on
  // time, but old ones, which the hands feel in the steering, and a second or two later they come late too: the extra sharpness goes at once, no more than that)
  const p = view && view.prof && view.prof.stats;
  if (p && p !== res.lagOf) {
    res.lagOf = p; if (p.lag && p.from >= res.from) res.lag = Math.min(res.lag, p.lag);
    if (p.from >= res.from && p.lag >= res.lag + Math.max(2, 15 / want) && res.k > 1.01 && !fullRes()) { less(t); fit(); keepRes(); return; }
  }
  if (t - res.since < 1000) return;
  // (the extra sharpness goes first, once three seconds have been bad, or one more soon after a step: one alone, another program busy or a
  // notification, says nothing about the size. A good second takes a tenth of a bad one back)
  if (res.n && res.late / res.n >= 0.08 && res.k > 1.01 && !fullRes()) {
    if (++res.poor > 2) { less(t); res.poor = 1.5; fit(); keepRes(); }
    res.room = []; res.n = res.late = 0; res.since = t; return;
  }
  // (and what has held for a while (20 s), every refresh or a size of 1 or less, isn't given up for one bad second either: for the second of two.
  // Every refresh at a size under 1 has to come clean, or every other one at 1 looks better: half as many late are too many)
  const poor = !!res.n && res.late / res.n >= (quick && res.fast && res.k < 0.99 ? 0.04 : 0.08), held = t - Math.max(res.upAt, res.fastAt);
  if (poor && held > 20000 && (res.poor += 1) < 1.5) { res.room = []; res.n = res.late = 0; res.since = t; return; }
  res.poor = poor ? 0 : Math.max(0, res.poor - 0.1);
  // Every refresh of a fast screen, or every other: every one wherever the computer can. At 60 pictures a second a bend sweeps the
  // scene some 50 to 80 of a wide screen's pixels on from one picture to the next, which looks choppy however steady they come;
  // it was every other one for everybody, for the sake of chips that couldn't keep up. Those still get that: pictures late, and it is
  // back to every other one, before anything is taken from the picture itself (but a size under 1 just raised goes back first); tried again
  // later (again), after ten seconds at a size of 0.7 already: it shows more than the last of the sharpness
  if (quick) {
    const may = !PHONE && !LITE && !(window.stuntsFx && stuntsFx.fast === false), was = res.fast;
    if (!may) res.fast = false;
    else if (res.fast && poor && !(res.sizeAt > res.fastAt && t - res.sizeAt < 10000)) { res.fastHold = again(res.fastHold, t - res.fastAt, 30000, 480000); res.fast = false; res.fastAt = t; }
    else if (!res.fast && !res.late && (res.k >= (res.fastHold > 10000 ? 1 : 0.7) || fullRes()) && t - res.fastAt > res.fastHold && t - res.upAt > 1500) { res.fast = true; res.fastAt = t; }
    if (res.fast !== was) { try { localStorage.setItem('stunts-fast', res.fast ? '1' : '0'); } catch (_) {} res.n = res.late = 0; res.since = t; res.lag = 9; res.room = []; return; }   // (lag: counted in pictures, so another rate, another best)
  }
  if (fullRes()) { res.n = res.late = 0; res.since = t; return; }
  const k0 = res.k;
  // (still late at the lowest resolution, six seconds running: an effect less (stuntsFx.low, hires-view.js: the water's
  // reflections and grass first, then the shadows), kept; the Effects menu shows it and takes it back. Issue 18)
  const slow = !!res.n && res.late / res.n >= 0.1, fx = window.stuntsFx;
  if (slow && res.k <= (res.kmin || 0.05) * 1.001) {
    if (++res.slow >= 6 && fx && fx.auto !== false && (fx.low | 0) < 2) { fx.low = (fx.low | 0) + 1; res.slow = 0; try { localStorage.setItem('stunts-fx', JSON.stringify(fx)); } catch (_) {} if (view && view.applyFx) view.applyFx(); }
  } else res.slow = 0;
  // (the steps down of one bad spell count as one; then the first step up waits (again: half a minute or more where the size had not
  // held), and the rest follow after a fifth of that each, two seconds at least. With every step up tried after two seconds, a chip that
  // runs a little short went up and down for ever, some 30 steps a minute, each a new picture buffer and a visible hitch, worst on a wide screen)
  if (slow) { if (res.sizeAt) res.hold = again(res.hold, t - res.sizeAt, 30000, 300000); res.sizeAt = 0; res.k = Math.max(res.kmin || 0.05, res.k * 0.85); res.upAt = t; }
  else if (!res.late && res.k < 1 && t - res.upAt > (res.sizeAt ? Math.max(2000, res.hold / 5) : res.hold)) { res.k = Math.min(1, res.k * 1.15); res.upAt = res.sizeAt = t; }
  if (!slow) sharpen(t);
  res.n = res.late = 0; res.since = t;
  if (res.k !== k0) { fit(); keepRes(); }
}
function frame(t) {   // t: the display frame's time (steadier than reading the clock mid-work)
  if (devicePixelRatio !== fitAt) { fitAt = devicePixelRatio; fit(); }   // (the window moved to a screen of another scaling: that comes with no resize where its size stays the same)
  // (on a screen faster than 100 Hz: every refresh where the computer keeps up, else every other one, see resTick; ?fps120 always all)
  // (by the screen's own interval, measured: a fixed 10 ms let a refresh that came a little early draw twice in a row)
  const all = FPS120 || res.fast && !PHONE && !LITE && !(window.stuntsFx && stuntsFx.fast === false), draw = all || res.disp >= 10 || t - (frame.at || 0) > res.disp * 1.5;
  if (view) view.everyRefresh = FPS120 || all && res.disp < 10;
  resTick(t, draw, !!(view && view.raceView && !OG_MODE && t - (view.lastFrame || 0) < 1500));   // (OG mode: no 3D view in the picture, nothing to judge)
  const PL = window.perfLog, j0 = PL ? performance.now() : 0;   // (the performance log, while its box shows: perflog.js)
  if (!draw) { if (PL) PL.tick(t, false, 0); requestAnimationFrame(frame); return; }
  frame.at = t;
  // one snapshot of the screen and the see-through marks for this whole frame: the game runs on meanwhile,
  // and two layers built from different moments leave holes where pixels turned see-through in between
  let hold = unfinished(); rawNow.set(mem.subarray(0xA0000, 0xA0000 + 64000)); hold = unfinished() || hold;   // (asked before the copy and after it: begun or ended meanwhile, the copy is of both)
  pointerOff(rawNow, t);
  if (!hold) heldSince = 0; else if (!heldSince) heldSince = t; else if (t - heldSince > 3000) hold = false;
  if (!hold) { scr.set(rawNow); mk.set(bgU8.subarray(128000, 192000)); ogView.set(bgU8.subarray(256000, 320000)); }
  for (let i = 0; i < 256; i++) rgb[i] = 0xFF000000 | ((pal[i * 3 + 2] * 255 / 63) << 16) | ((pal[i * 3 + 1] * 255 / 63) << 8) | (pal[i * 3] * 255 / 63);
  // the high-res layer shows while frames arrive, and for as long as see-through pixels remain on screen
  // (only pixels the worker made see-through count: bgU8[128000..] marks them; the game itself also uses
  // colour 233 in places such as the credits)
  // (marks are dropped where the screen changed only once 3D frames stopped: the worker marks the back
  // buffer a moment before the game copies it to the screen)
  let keyed = false, anyKey = false;
  // (the track menu's overview is a single frame, published before the menu reaches the screen: its marks
  // are kept while the menu is up, dialogs opening and closing over it included)
  // (the worker marking a frame, or a frame not yet taken: not idle; a mark left on for a second is ignored)
  if (!sceneI[13]) frame.busy = null; else if (frame.busy == null) frame.busy = t;
  const busy = frame.busy != null && t - frame.busy < 1000;
  const idle = view && !busy && sceneI[1] === view.seq && t - (view.lastFrame || 0) > 300 && !view.previewView;
  const edge = frame.edge || (frame.edge = new Uint8Array(200)); edge.fill(0);   // rows whose both ends are see-through (the 3D view may go past the frame there)
  const rowKey = frame.rowKey || (frame.rowKey = new Uint16Array(200)); rowKey.fill(0);   // see-through pixels per row (a row mostly see-through goes wide too: the crash's cracked glass touches the edges)
  let marked = 0, shown = 0;
  // (the game draws some 20 pictures a second, the page as many as the screen shows: the same one as last time is not counted again)
  const Z = frame.seen || (frame.seen = { S: new Uint32Array(scr.buffer), M: new Uint32Array(mk.buffer), s: new Uint32Array(16000), m: new Uint32Array(16000), rgb: new Uint32Array(256), edge: new Uint8Array(200), row: new Uint16Array(200), n: null, how: '', any: true });
  const like = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }, again = !!Z.n && like(Z.S, Z.s) && like(Z.M, Z.m);
  if (again) { edge.set(Z.edge); rowKey.set(Z.row); [marked, shown, keyed, anyKey] = Z.n; }
  else if (view) for (let i = 0; i < 64000; i++) {
    const m_ = mk[i];
    if (m_) marked++;
    if (scr[i] === StuntsHires.KEY) { anyKey = true; if (m_) { shown++; keyed = true; const x = i % 320, y = (i / 320) | 0; rowKey[y]++; if (x === 0 || x === 319) edge[y]++; } }
  }
  if (!again) { Z.s.set(Z.S); Z.m.set(Z.M); Z.edge.set(edge); Z.row.set(rowKey); Z.n = [marked, shown, keyed, anyKey]; }
  // (February 1991's opening film wipes the screen itself, black but for its stars, before each picture's see-through part is put there: half the time
  // that is what is looked at. The film goes on, as wide as the window)
  if (!keyed && view && view.introView && sceneI[6] && !OG_MODE) keyed = true;
  // H changes the look at once, but the picture on the screen only with the game's next: till that is up the page is laid out for the one that is
  // (ogUp), or the dashboard's sides went before their dashboard, and the HD view came out beside the 1990 picture
  if (frame.og !== OG_MODE) { frame.og = OG_MODE; frame.ogAt = t; frame.ogSeq = sceneI[1]; }
  const ogUp = frame.ogUp = !(view && view.raceView) || ends.at ? OG_MODE : !keyed && (OG_MODE || !!frame.ogUp && (hold || t - frame.ogAt < 500 && sceneI[1] - frame.ogSeq < 3));
  // (the score screens and the opponents' page out to the sides: looked for only in a new picture, or in new colours while neither
  // shows, and never where the 3D view shows; the original look stays 4:3)
  // (the car showroom: with the car's 3D view in its middle, or before that comes)
  const room = WIDE && !!view && !view.previewView && StuntsWide.isShow(showing);
  if (!WIDE || !view || keyed && !room) ends.at = 0; else if (room) ends.at = 5; else if (!again || ends.at === 5 || ends.opt !== sceneI[5] || !ends.at && !like(rgb, Z.rgb)) { ends.opt = sceneI[5]; findEnds(); }
  const out = !OG_MODE && (fit.out * (devicePixelRatio || 1) >= 1 || ends.at === 3 && ends.pic.hd || ends.at === 2) ? ends.at : 0;   // (the title's HD, and the desk under the opponents' buttons, in any window)
  if (endsCanvas.hidden !== !out) endsCanvas.hidden = !out;
  const whole = out > 1 && out < 5;   // (all of the picture drawn anew there, the game's own left out)
  if (whole || out === 5) drawWide(again); else if (out) drawEnds(out);
  // once 3D frames stop, marks are dropped where the screen changed, but only when the 3D view has mostly
  // gone (a menu or picture over it): a dialog or message over a paused view keeps its marks, so the view
  // shows again when it closes
  if (idle && !hold && shown < marked * 0.4) for (let i = 0; i < 64000; i++) if (scr[i] !== StuntsHires.KEY) { bgU8[128000 + i] = 0; mk[i] = 0; }
  if (view && view.previewView && (keyed ? (view.previewShown = true, false) : view.previewShown && !anyKey)) view.previewView = false;   // (left the menu)
  let CP = null; const dashOn = !!(view && view.raceView && !ogUp) && !!mem[(StuntsCode.DSEG << 4) + StuntsCode.SYM.dashb_toggle] && (DASHM !== 'curve' || !(CP = cockpit(keyed)) || dashSeen(CP));
  // the replay and pause panel: the black the game paints round it, below the 3D window, shows the 3D view instead (the
  // black reached from the screen's edges only, so the panel's own black, its clocks, stays), out to the wide edges too
  const hole = frame.hole || (frame.hole = new Uint8Array(64000)); hole.fill(0); let holed = false;
  if (view && view.raceView && !ogUp && keyed && !dashOn) {
    let yk = -1; for (let y = 199; y >= 0; y--) if (rowKey[y] > 0) { yk = y; break; }
    if (yk >= 100 && yk < 196) {
      const blk = i => rgb[scr[i]] === rgb[0] && (rgb[0] & 0xFFFFFF) === 0, st = [];
      const push = i => { if (!hole[i] && blk(i)) { hole[i] = 1; st.push(i); } };
      for (let y = yk + 1; y < 200; y++) { push(y * 320); push(y * 320 + 319); }
      for (let x = 0; x < 320; x++) push(199 * 320 + x);
      while (st.length) { const i = st.pop(), x = i % 320, y = (i / 320) | 0;
        if (x > 0) push(i - 1); if (x < 319) push(i + 1); if (y > yk + 1) push(i - 320); if (y < 199) push(i + 320); }
      if ((holed = hole.some(Boolean))) for (let y = yk + 1; y < 200; y++) edge[y] = 2;   // (all of it wide: the panel itself is the game's picture, over the view)
    }
  }
  let live = false;
  if (view) { view.ogHide = ogUp && !keyed && !!view.raceView; view.ogMask = ogView; }
  // (that film over, its last picture stands as long as the screen shows it, and is not drawn again: its shapes are gone)
  try { live = view && (view.introView && !sceneI[6] && sceneI[1] === view.seq ? keyed : view.render(t, keyed)); }
  catch (e) { if (!frame.failed) { frame.failed = true; console.error(e); } live = false; }   // the original picture stays
  // (the intro's drive over the logo: all of it the 3D view's, its stars too, as wide as the window)
  const intro = !!live && keyed && !OG_MODE && !!view.introView;
  { const gh = !live, bh = !live || !!view.raceView || !!view.previewView || intro; if (glCanvas.hidden !== gh) glCanvas.hidden = gh; if (bgCanvas.hidden !== bh) bgCanvas.hidden = bh; }
  // (OG mode: the HD layers made invisible, not hidden: hiding rebuilds the page's layers, a hitch on switching)
  // (the track menu's overview is a still picture: OG mode shows the original's, kept at bg + 192000; any other
  // still 3D picture made before the switch has no original pixels to show, and stays HD until drawn again)
  const ogStill = OG_MODE && keyed && !!view.previewView, og = ogUp && (!keyed || ogStill);
  // (OG mode in a race: the 3D view's canvas over the original picture, showing only your ghost (hires-view.js, ogGhostDraw);
  // not once frames stop (paused, a dialog up): the ghost would lie over the dialog)
  const ogGh = og && live && view.raceView && view.ogGhost && t - (view.lastFrame || 0) < 250;
  const ogo = og && !ogGh ? '0' : '', bgo = og ? '0' : ''; if (glCanvas.style.opacity !== ogo) glCanvas.style.opacity = ogo; if (bgCanvas.style.opacity !== bgo) bgCanvas.style.opacity = bgo;   // (races: the 3D view draws its own sky)
  const ogz = og ? '1' : ''; if (glCanvas.style.zIndex !== ogz) glCanvas.style.zIndex = ogz;
  // the race view goes past the 4:3 frame on the rows where the screen shows it edge to edge (not the
  // dashboard, D: the cockpit is only that wide); menus, dialogs, panels and the results keep to the frame,
  // from the moment they are on screen
  // (the dashboard on or off (D) kept from race to race: saved when you change it in a race, put back as each race starts, also one started
  // again (R, or the menu): the game turns it off by itself there, and that was taken for your choice)
  if (view) { const a = (StuntsCode.DSEG << 4) + StuntsCode.SYM.dashb_toggle, inRace = !!((live || OG_MODE || ogUp) && view.raceView);   // (OG mode: the 3D view is drawn hidden, not live, in a race too)
    const at = (StuntsCode.DSEG << 4) + StuntsCode.SYM.state + 320, clock = mem[at] | mem[at + 1] << 8, again = inRace && frame.clockWas != null && clock < frame.clockWas && !mem[(StuntsCode.DSEG << 4) + StuntsCode.SYM.game_replay_mode];
    if (inRace && !frame.wasRace) Atomics.store(ogI, 4, 0);   // (what the last race's Replay Menu left is no business of this one)
    if (inRace && !frame.wasRace || again) { try { const v = localStorage.getItem('stunts-dash'); if (v != null) mem[a] = +v; } catch (_) {} }
    else if (inRace && frame.dashWas != null && mem[a] !== frame.dashWas && performance.now() - (frame.dashKey || -1e9) < 1500) { try { localStorage.setItem('stunts-dash', String(mem[a])); } catch (_) {} }
    // (back from the Replay Menu, once the race's clock runs again: what its Display Options left, kept and saved)
    const left = Atomics.load(ogI, 4);
    if (inRace && left && frame.clockWas != null && clock !== frame.clockWas) { Atomics.store(ogI, 4, 0); mem[a] = left - 1; try { localStorage.setItem('stunts-dash', String(mem[a])); } catch (_) {} }
    frame.clockWas = inRace ? clock : null;
    frame.wasRace = inRace; frame.dashWas = inRace ? mem[a] : null; }
  if (WIDE && view) {
    // (under water, once it has covered the whole view: nothing see-through any more, but the race is still on: from the roof strip
    // down to the dashboard, or to the bottom, one colour at both edges, and the dashboard's own left end below it; a replay's panel
    // may stand over the rows from 151 on, the gear change's picture at the right. Only inside the game's race routine: the Options
    // screen is one plain blue too)
    const sunk = !keyed && !!view.raceView && !ogUp && !!window.StuntsSurprise && StuntsSurprise.racing() && (() => { const P = dashOn ? CP : { top: 200, roof: 0 }, c = scr[(P ? P.roof : 0) * 320 + 6400]; if (!P || rgb[c] === rgb[0]) return false;
      for (let y = P.roof, n = mem[(StuntsCode.DSEG << 4) + StuntsCode.SYM.game_replay_mode] ? 151 : 200; y < n; y++) for (const x of y < P.top ? [0, 1, 2, 317, 318, 319] : [0, 1, 2]) if (scr[y * 320 + x] !== (y < P.top ? c : P.pic[y * 320 + x])) return false; return true; })();
    const dash = (live && keyed || sunk) && view.raceView && !og && dashOn;   // (keyed: only while the 3D view shows this very frame: leaving for a menu, the sides went with the picture, not a few frames later)
    if (intro) edge.fill(2);
    const race = live && (view.raceView || view.previewView || intro), side = (1 - 1 / (view.wide || 1)) / 2 * 100;
    const pts = [];
    let wideRows = 0;
    // (?dash=open|tex|both|hood: widescreen dashboard mockups. open: the windscreen rows (any see-through) wide, the 3D view out
    // to the sides; tex: the dash body carried out in its own pattern, mirrored; hood: the 3D view across all of it)
    const DM = dash ? DASHM : '';
    // (curve: a row above the dash that the game paints one solid colour edge to
    // edge (drowning's blue): left closed, and carried out to the sides as it is; the dash's own rows never count)
    const solidUp = new Uint8Array(200);
    if (DM === 'curve' && CP) { const kt = CP.top;
      for (let y = 0; y < kt; y++) { const o = y * 320, c = scr[o]; if (c === StuntsHires.KEY) continue; let ok = true;
        for (let x = 0; x < 6 && ok; x++) if (scr[o + x] !== c || scr[o + 314 + x] !== c) ok = false; solidUp[y] = ok ? 1 : 0; }
      // (water only when there's a lot of it: 15 rows or more of the one colour; a dash's own top line, solid edge to edge
      // just above it, filled the gap over the curve with brown)
      { const n = new Map(); for (let y = 0; y < kt; y++) if (solidUp[y]) { const c = scr[y * 320]; n.set(c, (n.get(c) || 0) + 1); }
        for (let y = 0; y < kt; y++) if (solidUp[y] && n.get(scr[y * 320]) < 15) solidUp[y] = 0; } }
    for (let y = 0; y < 200; y++) if (race && (edge[y] === 2 || DM === 'curve' && !solidUp[y] || rowKey[y] > 240 || DM === 'hood' || (DM === 'open' || DM === 'both') && rowKey[y] > 12)) { edge[y] = 2; wideRows++; }
    // (a gap of a few rows between wide ones, the 3D view showing above and below: wide too. A crack of the crash's glass meeting
    // the picture's edge on a row the Calculating Opponent Time box also crosses was neither see-through at its ends nor mostly,
    // and the view stopped at the 4:3 frame there: black bars out to the window's sides, issue 37; the dashboard's rows are many)
    if (race && !dash) for (let y = 1; y < 199; y++) if (edge[y] !== 2 && edge[y - 1] === 2) { let e = y; while (e < 200 && edge[e] !== 2) e++; if (e < 200 && e - y <= 4) { for (let k = y; k < e; k++) { edge[k] = 2; wideRows++; } } y = e; }
    if (wideRows === 200) pts.push('none');
    else {
      // down the left side band by band, then up the right
      const xs = [];
      for (let y = 0; y < 200; y++) { const w = race && edge[y] === 2; if (!xs.length || xs[xs.length - 1].w !== w) xs.push({ y, w }); }
      const L = [], R = [];
      xs.forEach((b, k) => { const y0 = b.y / 2, y1 = (k + 1 < xs.length ? xs[k + 1].y : 200) / 2, x = b.w ? 0 : side; L.push(x.toFixed(3) + '% ' + y0 + '%', x.toFixed(3) + '% ' + y1 + '%'); R.unshift((100 - x).toFixed(3) + '% ' + y1 + '%', (100 - x).toFixed(3) + '% ' + y0 + '%'); });
      pts.push(...L, ...R);
    }
    const clip = pts[0] === 'none' ? '' : 'polygon(' + pts.join(', ') + ')';
    if (glCanvas.dataset.clip !== clip) { glCanvas.dataset.clip = clip; glCanvas.style.clipPath = clip; }
    // (the dashboard: the rows the 3D view doesn't reach across, carried out to the sides in the cockpit's own colours,
    // so it reads as one wide cockpit and not a 4:3 panel between black bars: each row one hard colour, the game's own
    // palette colour nearest its outer few columns, no fading or smoothing across the rows: pixels, not a blur)
    // (and, out of the dashboard, any race row the game paints one solid colour out to both its edges: under water, the
    // drowning picture's blue, which stood between black bars)
    const KEYC = StuntsHires.KEY, solidRow = y => { const o = y * 320, c = scr[o]; if (c === KEYC) return false;
      for (let x = 0; x < 6; x++) if (scr[o + x] !== c || scr[o + 314 + x] !== c) return false; return true; };
    let solidAny = false;
    if (!dash && !og && (keyed && race || sunk) && view.raceView) for (let y = 0; y < 200; y++) if (edge[y] !== 2 && solidRow(y)) { solidAny = true; break; }
    { const sh = (!dash || DM === 'hood') && !solidAny; if (sidesCanvas.hidden !== sh) sidesCanvas.hidden = sh; }
    const curve = DM === 'curve';
    if (dash && DM !== 'hood' || solidAny) {
      if (curve) { drawSides(CP, solidUp); } else { drawSides.was = null;
      const cw = Math.max(320, Math.round(320 * (view.wide || 1))), m = (cw - 320) >> 1;
      if (sidesCanvas.width !== cw) { sidesCanvas.width = cw; sidesCanvas.height = 200; sidesCanvas.img = sidesG.createImageData(cw, 200); sidesCanvas.px = new Uint32Array(sidesCanvas.img.data.buffer); }
      const sp = sidesCanvas.px; sp.fill(0);
      const near = (r, g_, b_) => { let best = 0xFF000000, bd = 1e9; for (let i = 0; i < 256; i++) { const c = rgb[i], d = ((c & 255) - r) ** 2 + (((c >>> 8) & 255) - g_) ** 2 + (((c >>> 16) & 255) - b_) ** 2; if (d < bd) { bd = d; best = c; } } return best; };
      const row = (y, x0) => { let r = 0, g_ = 0, b_ = 0; for (let x = x0; x < x0 + 6; x++) { const c = scr[y * 320 + x] === StuntsHires.KEY && mk[y * 320 + x] ? 0 : rgb[scr[y * 320 + x]]; r += c & 255; g_ += (c >>> 8) & 255; b_ += (c >>> 16) & 255; } return near(r / 6, g_ / 6, b_ / 6); };
      // (the surface's colours: those making up a good share of the dash's own rows; for each side the column, within 72 of
      // its edge, with the most rows of those colours (nearest the edge on a tie): it runs between the gauges, not through them)
      // (each car's dashboard: a column near each edge, picked by hand, that runs through plain panel only (no gauges,
      // vents or switches); its pixels and its neighbour's (the grain) carried out to the sides. Unknown (add-on) cars:
      // the outermost columns)
      const carCode = String.fromCharCode(...mem.subarray((StuntsCode.DSEG << 4) + StuntsCode.SYM.gameconfig, (StuntsCode.DSEG << 4) + StuntsCode.SYM.gameconfig + 4));
      const dashCols = DASH_COLS[carCode] || { l: 0, r: 318 };
      for (let y = 0; y < 200; y++) {
        if (edge[y] === 2 || (!dash && !solidRow(y))) continue;
        const L = row(y, 0), R = row(y, 314), o = y * cw;
        if (DM === 'tex' || DM === 'both') {
          // (the dash's own surface carried out: a column near each edge that runs through surface only, its pixels and its
          // neighbour's (the grain) repeated outwards; chosen once a frame, below)
          const cl = dashCols.l, cr = dashCols.r, at = c => { const v = scr[y * 320 + c]; return v === StuntsHires.KEY ? 0 : rgb[v]; };
          for (let x = 0; x < m + 3; x++) { const k = (m + 2 - x) % 2;
            sp[o + x] = at(cl + k) || L; sp[o + cw - 1 - x] = at(cr - k) || R; }
        } else for (let x = 0; x < m + 3; x++) { sp[o + x] = L; sp[o + cw - 1 - x] = R; }   // (on a little under the picture: no gap where they meet)
      }
      sidesG.putImageData(sidesCanvas.img, 0, 0);
      }
    }
  }
  if (live) {
    // sky layer: the original skybox inside the 3D window, nothing elsewhere
    // (every see-through pixel shows what the original had there before it became see-through)
    const b = sceneI[15] ? sceneI[15] - 1 : sceneI[0];   // (the frame on screen, see hires-capture.js)
    // (each picture handed to the browser only when it changed: the game changes 20 times a second, the page draws 60; issue 37)
    // (nor worked out while its canvas is hidden, all through a race: the 3D view draws its own sky)
    let ch = false; if (!bgCanvas.hidden) for (let i = 0; i < 64000; i++) { const v = scr[i] === StuntsHires.KEY && mk[i] ? rgb[bgU8[b * 64000 + i]] : 0; if (bgPx[i] !== v) { bgPx[i] = v; ch = true; } }
    if (ch) bgG.putImageData(bgImg, 0, 0);
  }
  // the 3D window shows through the pixels the worker made see-through
  // (the Effects menu up, fx.js: what the game put over the 3D view since, its PAUSE box, left out; without the dashboard, all of it. And where
  // a message of the game's stood already ("Fasten your Seatbelt!"), the message as it was: else the box showed through its letters)
  const lift = live && !og && view.raceView ? window.stuntsFxUnder : null, liftAll = lift && !mem[(StuntsCode.DSEG << 4) + StuntsCode.SYM.dashb_toggle];
  // (up: see-through there, or the PAUSE box, which after H or a switch stands over the new picture with no mark of its own)
  // (nor worked out again from the same picture, colours and kind of view: in a race, but for the rarer things that change it: a hole, a lift, a still)
  const how = out && out !== 5 ? 'ends' + out : intro ? 'intro' : live && view.raceView && !lift && !ogStill && !holed && !view.stageShadow ? 'race' + og : ''; let pch = false;
  if (!(again && how && how === Z.how && like(rgb, Z.rgb))) { Z.any = false; for (let i = 0; i < 64000; i++) { const up = mk[i] || lift && window.stuntsPaused && scr[i] !== lift[i], c = lift && up && window.stuntsPaused ? lift[i] : scr[i], v = whole || out === 5 && StuntsWide.rim(i) || intro || hole[i] && live && !og || lift && up && (liftAll || lift[i] === StuntsHires.KEY) ? 0 : c === StuntsHires.KEY && up ? (ogStill ? rgb[bgU8[192000 + i]] : live && !og ? 0 : rgb[c]) : rgb[c]; if (v) Z.any = true; if (px[i] !== v) { px[i] = v; pch = true; } } if (out === 1) for (const i of ends.drop) if (px[i]) { px[i] = 0; pch = true; }
    // (the track menu at night: the record's line, black in 1990 on a sky of day, is white)
    if (live && !og && view.previewView && keyed && window.StuntsLight && StuntsLight.name === 'night') for (let y = 29; y < 40; y++) for (let x = 0; x < 320; x++) { let e = x; while (e < 320 && px[y * 320 + e] === rgb[0] && scr[y * 320 + e] !== StuntsHires.KEY) e++; if (e > x && e - x < 13) { px.fill(0xFFFFFFFF, y * 320 + x, y * 320 + e); pch = true; } x = Math.max(x, e); } }   // (a longer run is a box over it)
  Z.how = how; Z.rgb.set(rgb);
  // (a race without the dashboard: nothing of the game's own picture to see, and it need not be laid over the 3D view. Not hidden: see OG mode above)
  if (!DEBUG) { const o = how && !Z.any ? '0' : ''; if (canvas.style.opacity !== o) canvas.style.opacity = o; }
  if (live && !og && view.stageShadow && !view.previewView && openStage(view.stageShadow)) bgG.putImageData(bgImg, 0, 0);
  if (pch) g.putImageData(img, 0, 0);
  // (and only while the 3D view shows through in this very frame, or in OG mode: leaving car select or a race for the
  // high scores, the last 3D picture is kept a few frames more, and the settings line lingered over the next screen)
  { const now3d = live && (keyed || og); drawHud(t, now3d && view.raceView && !NOHUD, now3d); }
  // (3D side by side, V: what lies over the 3D view (the dashboard and the game's own picture, the side fills, the race
  // display) once in each half, squeezed as the 3D picture is, on a canvas of its own laid over them; they are hidden
  // meanwhile. A 3D screen stretches each half back to full width)
  { const over = [sidesCanvas, endsCanvas, canvas, ...document.querySelectorAll('#hud canvas'), StuntsArrow.el]; let h2 = document.getElementById('hud2');
    const sbs = window.stuntsStereo === 2 && !ogUp && live && view.raceView;
    if (sbs) {
      const g = glCanvas.getBoundingClientRect(), dpr = devicePixelRatio || 1, W = Math.round(g.width * dpr), H = Math.round(g.height * dpr);
      if (!h2) { h2 = document.createElement('canvas'); h2.id = 'hud2'; h2.style.cssText = 'pointer-events: none; z-index: 3'; document.getElementById('hud').after(h2); }
      if (h2.width !== W || h2.height !== H) { h2.width = W; h2.height = H; }
      h2.style.width = g.width + 'px'; h2.style.height = g.height + 'px'; h2.hidden = false;
      const c2 = h2.getContext('2d'); c2.clearRect(0, 0, W, H);
      for (const el of over) {
        if (el === StuntsArrow.el && StuntsArrow.inPage) { el.style.visibility = ''; continue; }   // (over a button or a menu of the page's: as it is)
        if (el.hidden || el.parentNode.hidden || !el.width || !el.height || getComputedStyle(el).display === 'none') continue;
        el.style.visibility = 'visible';   // (measured as it lies)
        const r = el.getBoundingClientRect(), x = (r.left - g.left) * dpr, y = (r.top - g.top) * dpr, w = r.width * dpr, h = r.height * dpr;
        c2.imageSmoothingEnabled = getComputedStyle(el).imageRendering !== 'pixelated';
        for (const half of [0, W / 2]) { c2.save(); c2.globalAlpha = +getComputedStyle(el).opacity; c2.beginPath(); c2.rect(half, 0, W / 2, H); c2.clip(); c2.drawImage(el, half + x / 2, y, w / 2, h); c2.restore(); }   // (the dashboard's sides reach a little past the window: not into the other half)
        el.style.visibility = 'hidden';
      }
    } else { if (h2 && !h2.hidden) { h2.hidden = true; for (const el of over) el.style.visibility = ''; } } }
  if (frame.shot) { frame.shot = false; screenshot(); }
  if (PL) PL.tick(t, true, performance.now() - j0);
  requestAnimationFrame(frame);
}
// a screenshot (F10, qol.js): the page's layers as they show, at the display's own resolution, in one PNG; taken
// straight after the frame is drawn (the 3D view's picture is only there until the frame ends)
function screenshot() {
  const dpr = window.devicePixelRatio || 1, W = Math.round(innerWidth * dpr), H = Math.round(innerHeight * dpr);
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const c = out.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
  // (in the order they show: the 3D view's over the picture in OG mode, where it holds only the ghost)
  const layers = [...document.querySelectorAll('canvas#bg, canvas#gl, canvas#sides, canvas#ends, canvas#screen, #hud:not([hidden]) canvas, canvas#hud2')].sort((a, b) => (+getComputedStyle(a).zIndex || 0) - (+getComputedStyle(b).zIndex || 0));
  for (const el of layers) {
    const st = getComputedStyle(el);
    if (el.hidden || st.display === 'none' || st.visibility === 'hidden' || +st.opacity === 0 || !el.width || !el.height) continue;
    const r = el.getBoundingClientRect(), x = r.left * dpr, y = r.top * dpr, w = r.width * dpr, h = r.height * dpr;
    c.save();
    // (the 3D view's clip, a polygon in % of its own box, as the page shows it)
    const m = /polygon\((.*)\)/.exec(st.clipPath || '');
    if (m) { c.beginPath(); m[1].split(',').forEach((pt, i) => { const [px, py] = pt.trim().split(/\s+/).map(parseFloat); const X = x + px / 100 * w, Y = y + py / 100 * h; i ? c.lineTo(X, Y) : c.moveTo(X, Y); }); c.closePath(); c.clip(); }
    c.imageSmoothingEnabled = st.imageRendering !== 'pixelated'; c.globalAlpha = +st.opacity;   // (the keys' plate, faint)
    try { c.drawImage(el, x, y, w, h); } catch (_) {}
    c.restore();
  }
  out.toBlob(b => {
    if (!b) return;
    const d = new Date(), z = n => String(n).padStart(2, '0');
    const a = document.createElement('a'); a.href = URL.createObjectURL(b);
    a.download = `stunts-${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}.png`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    if (window.qolSay) qolSay('Screenshot saved (' + W + '\u00d7' + H + ')');
  }, 'image/png');
}
requestAnimationFrame(frame);
