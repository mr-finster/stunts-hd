// The list of the controls: "Controls" in the Options screen's second box opens it (ui.js, option), in the look of the Effects menu
// (fx.js) and drawn with the page's kit. What each button does, with the signs of what you play with (UI.dev): the keyboard's keys,
// or your own pad's buttons; the other set at once when the other is used. The buttons themselves are UI.dev.PAD's, the very table a
// pad's presses are read by (qol.js, pollPad): here are only the words, one table of them, for the welcome page's Keys too (setup.js).
// Loaded with the page: open() is asked for once the game is there.
'use strict';
const StuntsControls = (() => {
  const UI = StuntsUI, { COL } = UI, dev = UI.dev;
  // (a line: its words; the keys it stands for, as in UI.dev.PAD, the pad's buttons found by them; what is printed on the keyboard's own; and
  // which those are, where the game has others for a hand on the arrows. A line whose keys no button does is left out for a pad)
  const LIST = [
    { mode: 'race', head: 'In a race', rows: [
      ['Accelerate', ['ArrowUp'], ['up']], ['Brake', ['ArrowDown'], ['down']], ['Steer', ['ArrowLeft', 'ArrowRight'], ['left', 'right']], ['Gears up, down', ['Space', 'Enter'], ['A', 'Z'], ['KeyA', 'KeyZ']],
      ['Camera', ['KeyC'], ['C']], ['Rewind (hold)', ['KeyQ'], ['Q']], ['Start again', ['KeyR'], ['R']], ['Dashboard', ['KeyD'], ['D']], ['1990 / HD look', ['KeyH'], ['H']], ['Ghost', ['KeyG'], ['G']],
      ['Watch opponent', ['KeyT'], ['T']], ['Effects', ['KeyE'], ['E']], ['Pause', ['KeyP'], ['P']], ['Mouse steering', ['KeyM'], ['M']], ['Race menu', ['Escape'], ['Esc']] ] },
    { mode: 'menu', head: 'In the menus', rows: [
      ['Move', ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'], ['Arrows']], ['Choose', ['Enter'], ['Enter']], ['Back', ['Escape'], ['Esc']], ['Pages of a menu', ['PageUp', 'PageDown'], []], ['1990 / HD look', ['KeyH'], ['H']], ['Effects', ['KeyE'], ['E']],
      ['Share tracks', ['KeyI'], ['I']], ['Random track', ['KeyR'], ['R']], ['Camera in replays', ['KeyC'], ['C']], ['Replay to driving', ['DriveOn'], ['Backspace'], ['Backspace']], ['Full screen', ['KeyF'], ['F']] ] },
    { mode: 'ed', head: 'In the track editor', rows: [
      ['Map or pieces', ['Space'], ['Space']], ['Page of pieces', ['NumpadSubtract', 'NumpadAdd'], ['F1-F10'], ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10']], ['Track or Terrain', ['Terrain'], ['Shift+F1'], ['ShiftLeft', 'ShiftRight']], ['Check the track', ['KeyC'], ['C']], ['To Done', ['Escape'], []] ] },
  ];
  const rowsOf = (g, kind) => g.rows.map(([word, codes, keys, own]) => ({ word, codes, own: own || codes, mode: g.mode, signs: dev.signs(codes, keys, g.mode, kind) })).filter(r => r.signs.length);

  // ---- where things stand, in dots; u: a dot's size on the page. Two columns, the race's and all the rest; on a phone on its side three, the
  // race's lines going on in the second. As large as the longer of the two sets needs, the keys' and the pad's: nothing moves from one to the other
  let u = 2, L = null, down = false, over = false, drawn = '';
  const held = new Set();   // (the keys held down now, or a pad's buttons by number: their lines are lit)
  function columns(three, kind) {
    const [r, m, e] = LIST.map(g => ({ head: g.head, rows: rowsOf(g, kind) })); if (!three) return [[r], [m, e]];
    const n = Math.ceil((r.rows.length + e.rows.length + 1) / 2); return [[{ head: r.head, rows: r.rows.slice(0, n) }], [{ head: '', rows: r.rows.slice(n) }, e], [m]];
  }
  const RH = 13, HEAD = 15, GAP = 5, signW = r => r.signs.reduce((a, s) => a + s.w + 1, -1), tall = c => c.reduce((h, g) => h + HEAD + g.rows.length * RH, (c.length - 1) * GAP + 5);
  const signsW = c => Math.max(...c.flatMap(g => g.rows.map(signW))), colW = c => signsW(c) + 5 + Math.max(...c.flatMap(g => [UI.long(g.head, UI.wide()) - signsW(c) - 5, ...g.rows.map(r => UI.long(r.word, UI.slim()))])) + 12;
  function layout(three, tap) {
    const sets = ['keys', 'pad'].map(k => columns(three, k)), X = three ? 5 : 7, bh = Math.max(16, tap), l = { three, cols: [] }; let x = X, y = three ? 5 : 6;
    const h = Math.max(...sets.flat().map(tall)), top = y + (three ? bh : 13) + 4; sets[0].forEach((_, i) => { const w = Math.max(...sets.map(s => colW(s[i]))); l.cols.push({ x, y: top, w, h }); x += w + 3; });
    l.w = x - 3 + X; const IN = l.w - 2 * X; l.title = { x: X, y: three ? y + ((bh - 13) >> 1) : y, w: IN - (three ? bh + 3 : 0), h: 13 }; if (three) l.close = { x: l.w - X - bh, y, w: bh, h: bh };
    y = top + h + 4; if (!three) { const H = Math.max(25, bh); l.lcd = { x: X, y, w: IN - 56, h: H }; l.close = { x: l.w - X - 52, y: y + ((H - bh) >> 1), w: 52, h: bh }; y += H + 3; } l.h = y + (three ? 2 : 4); return l;
  }
  function fitMenu() {
    // (the Effects menu's sizes; it may cover more of the picture than that one: nothing on it changes as you look)
    const ww = innerWidth, wh = innerHeight, dpr = devicePixelRatio || 1, up = ww < wh * 0.8, touch = matchMedia('(pointer: coarse)').matches;
    const fits = three => v => { const l = layout(three, touch ? Math.ceil(40 / v) : 0); return l.w * v <= (up || three ? ww - 12 : v > (dpr > 1.5 ? 1.5 : 2) ? ww * 0.415 : ww * 0.66) && l.h * v <= wh - 8 && l; };
    let best = UI.dots(fits(false)); if (!up && (!best || best[0] < 1.5)) { const b = UI.dots(fits(true)); if (b && (!best || b[0] > best[0])) best = b; }
    if (!best) { const v = Math.max(1, Math.min(1.25, (ww - 8) / layout(false, 0).w)); best = [v, layout(false, touch ? Math.ceil(34 / v) : 0)]; }   // (no room for all of it: it scrolls)
    [u, L] = best; art.size(L.w, L.h, u); drawn = ''; dlg.style.setProperty('--u', u + 'px'); dlg.classList.toggle('tall', up);
    const b = L.close, e = hit.style; e.left = b.x * u + 'px'; e.top = b.y * u + 'px'; e.width = b.w * u + 'px'; e.height = b.h * u + 'px';
  }
  function draw() {
    if (!dlg.open || !L || !UI.ready()) return;
    const mouse = UI.by.mouse, k = [dev.sig, [...held], down, over, mouse].join('|'); if (k === drawn) return; drawn = k;
    const p = art, sl = UI.slim(), pad = dev.kind === 'pad', set = columns(L.three, dev.kind); p.c.clearRect(0, 0, L.w, L.h); p.panel(0, 0, L.w, L.h); p.title(L.title, 'Controls');
    set.forEach((c, i) => {
      const b = L.cols[i], sw = signsW(c); let y = b.y; p.display(b);
      c.forEach((g, j) => {
        if (j) { y += GAP - 1; p.box(b.x + 1, y, b.w - 2, 1, COL.dark); y++; }
        p.text(g.head, b.x + 5, y + 4, COL.yellow, UI.wide()); y += HEAD;
        for (const r of g.rows) {
          const on = pad ? r.codes.some(q => [].concat(dev.PAD[r.mode][q]).some(n => held.has(n))) : r.own.some(q => held.has(q)); if (on) p.box(b.x + 2, y - 1, b.w - 4, RH, COL.focus);
          let x = b.x + 5 + sw - signW(r); for (const s of r.signs) { dev.draw(p, s, x, y, false, on); x += s.w + 1; } p.text(r.word, b.x + 5 + sw + 5, y + 2, on ? COL.yellow : COL.teal, sl); y += RH;
        }
      });
    });
    if (L.lcd) {
      const [ls, rs] = dev.signs(['KeyG', 'KeyE'], [], 'race', 'pad').map(s => s.t), q = L.lcd, touch = matchMedia('(pointer: coarse)').matches; p.display(q);
      const t = UI.lines(pad ? `${ls} and ${rs}: a stick pressed in. The left stick works as the d-pad.` : touch ? 'Touch the screen in a race and it has buttons of its own.' : 'With a gamepad? Press one of its buttons, and its signs are shown.', q.w - 10, sl).slice(0, 2);
      t.forEach((s, i) => p.text(s, q.x + 5, q.y + ((q.h - t.length * 10 + 1) >> 1) + i * 10, COL.teal, sl));
    }
    const b = L.close; p.press(b, L.three ? '' : 'Close', { green: true, down, focus: !mouse }); if (L.three) p.icon('cross', b.x + ((b.w - 8) >> 1), b.y + ((b.h - 8) >> 1) + (down ? 1 : 0), COL.white, COL.greenDark); if (mouse && over) p.hover(b);
    text();
  }

  // ---- the page's part: a dialog, the canvas in it, over it the one button, and the list in words for a screen reader
  const css = document.createElement('style');
  css.textContent = `
    #ctlmenu { border: 0; padding: 0; background: transparent; overflow: hidden auto; scrollbar-width: none; cursor: auto; outline: 0; max-width: 100vw; max-height: calc(100dvh - 4px);
      margin: auto max(calc(var(--u) * 6), env(safe-area-inset-right)) auto auto; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; }
    #ctlmenu.tall { margin: auto auto max(6px, env(safe-area-inset-bottom)); }
    #ctlmenu::backdrop { background: transparent; }
    #ctlmenu .in { position: relative; }
    #ctlmenu button { position: absolute; padding: 0; border: 0; background: none; outline: 0; cursor: pointer; touch-action: manipulation; }
    #ctlmenu ul { position: absolute; left: 0; top: 0; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); margin: 0; }`;
  document.head.appendChild(css);
  const dlg = document.createElement('dialog'), inn = document.createElement('div'), hit = document.createElement('button'), said = document.createElement('ul'), art = UI.sheet();
  dlg.id = 'ctlmenu'; dlg.setAttribute('aria-label', 'Controls'); inn.className = 'in'; hit.type = 'button'; hit.setAttribute('aria-label', 'Close'); inn.append(art.cv, hit, said); dlg.appendChild(inn); document.body.appendChild(dlg);
  // (a button's name in words: as an Xbox pad's are called, for the welcome page and a screen reader)
  const WORDS = { view: 'View', menu: 'Menu', LS: 'Left stick in', RS: 'Right stick in', du: 'D-pad up', dd: 'D-pad down', dlr: 'D-pad', dudlr: 'D-pad' }, KEYS = { up: 'Up arrow', down: 'Down arrow', left: 'Left arrow', right: 'Right arrow' };
  let told = ''; function text() { if (told === dev.sig) return; told = dev.sig; said.textContent = ''; for (const g of LIST) for (const r of rowsOf(g)) { const li = document.createElement('li'); li.textContent = g.head + ', ' + r.word + ': ' + r.signs.map(s => WORDS[s.t] || KEYS[s.t] || s.t).join(', '); said.appendChild(li); } }
  for (const ev of ['pointerdown', 'pointerup', 'pointermove', 'click']) dlg.addEventListener(ev, e => e.stopPropagation());   // (not the game's mouse)
  const opener = UI.option('ctlbtn', 'Controls', 'What each key or button does', 1.5, () => open());
  function open() {
    if (dlg.open || !UI.ready() || document.querySelector('dialog[open]')) return;
    if (window.qolLetGo) qolLetGo(); held.clear(); down = over = going = false; pad = null; fitMenu(); dlg.showModal(); hit.focus({ focusVisible: false }); draw();
  }
  function close() { if (dlg.open) dlg.close(); held.clear(); }
  addEventListener('resize', () => { if (dlg.open) { fitMenu(); draw(); } });
  UI.by.change(() => { if (!UI.by.mouse) over = false; held.clear(); draw(); });   // (the other of mouse and keys, or of keys and pad)
  hit.addEventListener('pointermove', e => { if (UI.by.mouse && !over) { over = true; draw(); } }); hit.addEventListener('pointerleave', () => { over = false; draw(); });
  hit.addEventListener('pointerdown', () => { down = true; over = UI.by.mouse; draw(); }); for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => { if (down) { down = false; draw(); } }, true);
  hit.addEventListener('click', close);
  // (a click beside it closes it; not a press that began inside and ended out there: as in fx.js)
  let downOut = false; dlg.addEventListener('pointerdown', e => { downOut = e.target === dlg; }); dlg.addEventListener('click', e => { const out = downOut; downOut = false; if (e.target === dlg && out) close(); });
  dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });
  // keys: none reach the game while it is up, nor the release of the one that closed it; the arrows scroll it where it is too long for the window
  const swallow = new Set();
  function onKey(e, dn) {
    if (!dn && swallow.has(e.code)) { swallow.delete(e.code); held.delete(e.code); e.stopImmediatePropagation(); e.preventDefault(); draw(); return; }
    if (!dlg.open || e.ctrlKey || e.metaKey) return; e.stopImmediatePropagation(); e.preventDefault(); if (!dn) return;   // (the browser's own, Ctrl+R: left to it)
    if (e.code === 'ArrowUp' || e.code === 'ArrowDown') dlg.scrollTop += e.code === 'ArrowUp' ? -40 : 40; if (e.repeat) return; swallow.add(e.code); held.add(e.code);
    if (/^(Escape|Enter|NumpadEnter|Space)$/.test(e.code)) close(); else draw();
  }
  addEventListener('keydown', e => onKey(e, true), true); addEventListener('keyup', e => onKey(e, false), true); addEventListener('blur', () => { held.clear(); draw(); });
  // the button on the Options screen; and a pad while the list is up (qol.js leaves the game its keys alone): each button lights its line, A, B or Start
  // closes, as it is let go (held on, it was one for the game). Of a standard pad only: a wheel that shows as one numbers its buttons its own way
  let pad = null, going = false;
  const loop = () => {
    requestAnimationFrame(loop); const on = !!window.stuntsOptions && !document.getElementById('setup'); opener.place(on); if (!dlg.open) return; if (!on) return close();
    const gp = navigator.getGamepads && !(window.stuntsWheel && stuntsWheel.active) ? [...navigator.getGamepads()].find(g => g && g.connected && g.mapping === 'standard') : null; if (!gp) { pad = null; return; }
    const x = gp.axes[0] || 0, y = gp.axes[1] || 0, now = new Set(gp.buttons.flatMap((b, i) => b.pressed || b.value > 0.3 ? [i] : [])); if (y < -0.6) now.add(12); if (y > 0.6) now.add(13); if (x < -0.6) now.add(14); if (x > 0.6) now.add(15);
    const was = pad; pad = now; if (!was) { for (const i of now) stale.add(i); return; } for (const i of [...stale]) if (!now.has(i)) stale.delete(i);   // (held since before it opened: not a press)
    if (now.has(12) || now.has(13)) dlg.scrollTop += now.has(12) ? -6 : 6;
    if (dev.kind === 'pad') { held.clear(); for (const i of now) if (!stale.has(i)) held.add(i); }
    const x1 = [0, 1, 9].some(i => now.has(i) && !stale.has(i)); if (x1) going = down = true; draw(); if (going && !x1) close();
  };
  const stale = new Set(); requestAnimationFrame(loop);

  // ---- for the welcome page: the pad's half of the list, in the look of its table of keys
  function table() {
    const kbd = s => `<kbd>${WORDS[s.t] || s.t}</kbd>`; return LIST.map(g => `<h3>${g.head}</h3><div class="keys pad">` + rowsOf(g, 'pad').map(r => `<span>${dev.signs(r.codes, [], g.mode, 'pad', 'xbox').map(kbd).join(' ')}</span><span>${r.word}</span>`).join('') + '</div>').join('');
  }
  return { LIST, open, close, table, get up() { return dlg.open; } };
})();
window.StuntsControls = StuntsControls;
