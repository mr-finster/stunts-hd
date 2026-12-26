// The Effects menu: the HD view's effects one by one (issue 41), e.g. the sharp picture with the original's explosion, or
// no shadows on a slow graphics chip. Opened with E (in the HD look, not while the game reads typed text; a race is
// paused under it, as when the page loses the focus) or by its button on the game's Options screen, below the Wheel's;
// worked with the mouse, a finger, the keys (arrows, Enter, Esc or E again) or a gamepad (d-pad, A, B). Each switch is
// live but antialiasing (the WebGL context's own: after a reload), kept as JSON in localStorage 'stunts-fx'; the
// address's switches (?noshadow, ?norefl, ?full) still win.
// Uses the page's globals: view, mem, ogI, key, fit, hud, OG_MODE, typing, hudFont, hudText (main.js) and stuntsFx (hires-view.js).
'use strict';
(function () {
  const FX = window.stuntsFx;
  if (!FX || !view || !view.modern) return;   // (the HD view only: ?classic, ?lowres have none of these)
  const D = StuntsCode.DSEG << 4, S = StuntsCode.SYM, Q = location.search;
  const racing = () => view.raceView && performance.now() - (view.lastFrame || 0) < 400 && mem[D + S.game_replay_mode] === 0;
  const save = () => { try { localStorage.setItem('stunts-fx', JSON.stringify(FX)); } catch (_) {} };
  // (each switch: its name, its key in FX, the address's switch that overrules it (and the value it forces), what follows a change)
  const HAS_ROMS = (() => { try { return localStorage.getItem('stunts-mt32-roms') === '1'; } catch (_) { return false; } })(), MT0 = !!(window.stuntsMt32 && stuntsMt32.on);
  const ITEMS = [
    { label: 'Shadows', k: 'shadows', url: /[?&]noshadow\b/, forced: false, note: () => FX.shadows && low() >= 2 ? ' (auto off)' : '' },
    { label: 'Water reflections', k: 'refl', url: /[?&]norefl\b/, forced: false, note: () => FX.refl && low() >= 1 ? ' (auto off)' : '' },
    { label: 'HD explosions', k: 'boom', then: () => Atomics.store(ogI, 3, FX.boom ? 0 : 1) },   // (off: the original's own, hires-capture.js)
    { label: 'Car crumpling', k: 'crumple' },
    // (small additions to the look, off until chosen: what the wheels throw up, the water moving)
    { label: 'Clouds with depth', k: 'sky3d' },
    { label: 'Detailed models', k: 'detail' },   // (more parts on the track's buildings and pieces: hires-detail.js)
    { label: 'Dust and tyre smoke', k: 'dust' },
    { label: 'Moving water', k: 'waves', note: () => FX.waves && !FX.refl ? ' (needs reflections)' : '' },
    { label: 'Full resolution', k: 'full', url: /[?&]full\b/, forced: true, then: () => fit() },
    // (a fast screen: every refresh drawn, twice the pictures and about twice the power, or every other; main.js resTick)
    { label: 'Full refresh rate', k: 'fast', then: () => { res.fast = FX.fast; res.fastAt = 0; res.fastHold = 60000; }, note: () => !FX.fast ? '' : res.disp >= 10 ? ' (for 120 Hz)' : res.fast ? '' : ' (auto off)' },
    // (effects switched off by themselves while the computer can't keep up, hires-view.js fxLow; any change here starts afresh)
    { label: 'Lower when slow', k: 'auto' },
    // (which sound card plays: our own, or the AdLib as it was; at once, no reload: main.js stuntsCard. of: what off and on are called)
    { label: 'Sound card', k: 'card', of: ['AdLib (original)', 'Stunts HD'], url: /[?&]adlib\b/, forced: false, then: () => { if (SOUND === 'ad' && actx) stuntsCard.play(); }, note: () => MT0 ? ' (MT-32 is on)' : SOUND !== 'ad' ? ' (not in use)' : FX.card !== false && stuntsCard.error ? ' (failed: AdLib)' : '' },
    // (the Roland MT-32's music in place of theirs, once your two ROM files are kept in this browser (dropped on the
    // page, qol.js): the game picks its sound driver as it starts, so after a reload. Issue 13)
    ...(HAS_ROMS ? [{ label: 'MT-32 music', k: 'mt32', url: /[?&]mt32\b/, forced: true, note: () => !!FX.mt32 !== MT0 ? ' (reload)' : '' }] : []),
    { label: 'Antialiasing', k: 'aa', note: () => FX.aa !== AA0 ? ' (reload)' : '' },   // (the WebGL context's own: only a new one changes it)
    { label: 'Close' },
  ];
  const AA0 = FX.aa, low = () => window.stuntsFxLow ? window.stuntsFxLow() : 0;
  const on = it => it.url && it.url.test(Q) ? it.forced : FX[it.k];
  function flip(it) {
    if (!it.k || it.url && it.url.test(Q)) return;
    FX[it.k] = !FX[it.k]; FX.low = 0; save(); view.applyFx(); if (it.then) it.then();
  }
  const css = document.createElement('style');
  css.textContent = `
    #fxbtn { position: fixed; z-index: 5; display: none; padding: 0; border: 0; background: #aaa; cursor: pointer;
      box-shadow: inset var(--b) var(--b) 0 #fff, inset calc(-1 * var(--b)) calc(-1 * var(--b)) 0 #555; outline: var(--b) solid transparent; }
    #fxbtn:hover, #fxbtn:focus-visible { outline-color: #ff5; }
    #fxbtn canvas { display: block; width: 100%; height: 100%; image-rendering: pixelated; pointer-events: none; }
    #fxmenu { border: 0; padding: 0; background: transparent; max-width: calc(100vw - 24px); max-height: calc(100vh - 24px); cursor: auto; }
    #fxmenu::backdrop { background: rgba(0, 0, 0, .55); }
    #fxmenu .box { background: #aaa; padding: calc(var(--u) * 8) calc(var(--u) * 10) calc(var(--u) * 9); display: grid; gap: calc(var(--u) * 1.5);
      box-shadow: inset var(--b) var(--b) 0 #fff, inset calc(-1 * var(--b)) calc(-1 * var(--b)) 0 #555; }
    #fxmenu canvas { display: block; position: static; transform: none; image-rendering: pixelated; pointer-events: none; }   /* (the page centres every canvas absolutely: not these) */
    #fxmenu .title { margin: 0 auto calc(var(--u) * 5); }
    #fxmenu .it { display: flex; align-items: center; gap: calc(var(--u) * 10); min-height: calc(var(--u) * 11); padding: 0 calc(var(--u) * 4); cursor: pointer; outline: var(--b) solid transparent; }
    #fxmenu .it:focus { outline-color: #ff5; }
    #fxmenu .it .l { margin-right: auto; }
    #fxmenu .v { min-width: calc(var(--u) * 24); }`;
  document.head.appendChild(css);
  const btn = document.createElement('button'); btn.id = 'fxbtn'; btn.type = 'button'; btn.title = 'The HD effects, one by one (E)';
  const bc = document.createElement('canvas'); btn.appendChild(bc); document.body.appendChild(btn);
  const dlg = document.createElement('dialog'); dlg.id = 'fxmenu';
  dlg.innerHTML = '<div class="box"><canvas class="title" data-t="Effects"></canvas>' + ITEMS.map((it, i) => `<div class="it" tabindex="-1" data-i="${i}"><canvas class="l"></canvas><canvas class="v"></canvas></div>`).join('') + '</div>';
  document.body.appendChild(dlg);
  for (const el of [btn, dlg]) for (const ev of ['pointerdown', 'pointerup', 'pointermove', 'click']) el.addEventListener(ev, e => e.stopPropagation());   // (not the game's mouse)
  const rows = [...dlg.querySelectorAll('.it')];
  let gu = 2, idx = 0;
  // (text in the game's font, black, at the size of the game's own pixels: as the Wheel menu, lgffb.js)
  function paint(cv, t) {
    const font = hudFont(); if (!font) return;
    if (t == null) t = cv.dataset.t || '';
    const k = t + '@' + gu; if (cv.dataset.p === k) return; cv.dataset.p = k;
    const dpr = devicePixelRatio || 1, u = gu * dpr * (cv.classList.contains('title') ? 1.2 : 1);
    const m = document.createElement('canvas').getContext('2d'), w = t ? hudText(m, font, t, 0, 8 * u, u, 'left', 0, 0, '0,0,0', false) : 0;
    cv.width = Math.max(1, Math.ceil(w)); cv.height = Math.ceil(9 * u);
    cv.style.width = cv.width / dpr + 'px'; cv.style.height = cv.height / dpr + 'px';
    if (t) hudText(cv.getContext('2d'), font, t, 0, 8 * u, u, 'left', 1, 0, '0,0,0', false);
  }
  function render() {
    ITEMS.forEach((it, i) => { paint(rows[i].querySelector('.l'), it.label); paint(rows[i].querySelector('.v'), !it.k ? '' : (it.of || ['Off', 'On'])[on(it) ? 1 : 0] + (it.url && it.url.test(Q) ? ' (address)' : it.note ? it.note() : '')); });
  }
  const move = d => { idx = (idx + d + rows.length) % rows.length; rows[idx].focus(); };
  const act = () => { const it = ITEMS[idx]; if (it.k) { flip(it); render(); } else close(); };
  const tapKey = code => { const ev = { code, key: code.slice(3).toLowerCase(), repeat: false, preventDefault() {} }; key(ev, true); setTimeout(() => key(ev, false), 80); };
  function open() {
    if (dlg.open || document.querySelector('dialog[open]')) return;
    gu = Math.max(1.5, Math.min(3, document.getElementById('screen').getBoundingClientRect().height / 200));
    dlg.style.setProperty('--u', gu + 'px'); dlg.style.setProperty('--b', Math.max(1, Math.round(gu)) + 'px');
    if (racing()) tapKey('KeyP');   // (a race waits under the menu: paused, as when the page loses the focus, qol.js; any key goes on)
    dlg.showModal(); paint(dlg.querySelector('.title'));
    idx = 0; render(); rows[idx].focus();
  }
  function close() { if (dlg.open) dlg.close(); hud.drawn = null; }
  btn.addEventListener('click', open);
  rows.forEach((r, i) => {
    r.addEventListener('pointerenter', () => { idx = i; r.focus(); });
    r.addEventListener('click', () => { idx = i; r.focus(); act(); });
  });
  // (a click on the backdrop closes it; not a press that began inside and ended out there)
  let downOut = false; dlg.addEventListener('pointerdown', e => { downOut = e.target === dlg; });
  dlg.addEventListener('click', e => { if (e.target === dlg && downOut) close(); });
  dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });
  // keys: E opens it; while it's up, its keys, and none reach the game (nor their releases)
  const swallow = new Set();
  function onKey(e, down) {
    if (!down && swallow.has(e.code)) { swallow.delete(e.code); e.stopImmediatePropagation(); e.preventDefault(); return; }
    if (dlg.open) {
      e.stopImmediatePropagation(); e.preventDefault();
      if (!down) return;
      swallow.add(e.code);
      const c = e.code;
      if (c === 'ArrowUp' || (c === 'Tab' && e.shiftKey)) move(-1);
      else if (c === 'ArrowDown' || c === 'Tab') move(1);
      else if ((c === 'Enter' || c === 'NumpadEnter' || c === 'Space' || c === 'ArrowLeft' || c === 'ArrowRight') && !e.repeat) act();
      else if ((c === 'Escape' || c === 'KeyE') && !e.repeat) close();
      return;
    }
    if (down && e.code === 'KeyE' && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey && !OG_MODE && !typing() && !document.getElementById('setup') && !document.querySelector('dialog[open]')) {   // (E: no key of the game's)
      swallow.add(e.code); e.stopImmediatePropagation(); e.preventDefault(); open();
    }
  }
  addEventListener('keydown', e => onKey(e, true), true);
  addEventListener('keyup', e => onKey(e, false), true);
  // the button, on the Options screen (window.stuntsOptions, main.js) below the Wheel's (lgffb.js), in the game's button
  // style; and a gamepad in the menu (qol.js leaves the game its keys alone while it's up): d-pad, A to switch, B to close
  let drawn = '', pad = {};
  const loop = () => {
    requestAnimationFrame(loop);
    const shown = !!window.stuntsOptions && !document.getElementById('setup') && !OG_MODE;
    const d = shown ? 'block' : 'none'; if (btn.style.display !== d) btn.style.display = d;
    if (dlg.open) {
      const gp = navigator.getGamepads ? [...navigator.getGamepads()].find(g => g && g.connected) : null;
      const b = i => !!(gp && gp.buttons[i] && gp.buttons[i].pressed), y = gp && gp.axes[1] || 0;
      const now = { u: b(12) || y < -0.6, d: b(13) || y > 0.6, a: b(0), x: b(1) || b(9) }, was = pad; pad = now;
      if (now.u && !was.u) move(-1); if (now.d && !was.d) move(1); if (now.a && !was.a) act(); if (now.x && !was.x) close();
    } else pad = { u: true, d: true, a: true, x: true };   // (the press that opened something isn't taken for one in here)
    if (!shown) return;
    const r = document.getElementById('screen').getBoundingClientRect(), u = r.height / 200;
    const hr = document.getElementById('gl') && document.getElementById('gl').getBoundingClientRect(), g = hr && hr.width ? hr : r, mg = g.height * 0.04;
    const w = Math.round(60 * u), h = Math.round(13 * u);
    btn.style.left = Math.round(g.right - mg - w) + 'px'; btn.style.top = Math.round(g.top + mg * 0.6 + 40 * u) + 'px';
    btn.style.width = w + 'px'; btn.style.height = h + 'px'; btn.style.setProperty('--b', Math.max(1, Math.round(u)) + 'px');
    const dpr = devicePixelRatio || 1, k = w + 'x' + h + '@' + dpr, font = hudFont();
    if (drawn !== k && font) {
      drawn = k; bc.width = Math.round(w * dpr); bc.height = Math.round(h * dpr);
      const c = bc.getContext('2d'), uu = u * dpr; c.clearRect(0, 0, bc.width, bc.height);
      hudText(c, font, 'Effects', bc.width / 2, bc.height / 2 + 3 * uu, uu * 0.75, 'center', 1, 0, '0,0,0', false);
    }
  };
  requestAnimationFrame(loop);
})();
