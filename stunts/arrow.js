// The mouse pointer: the game's own arrow, on a small canvas of its own over all of the page. The game draws it into its
// 4:3 picture, where it can't leave that picture and cuts into the 3D view's rows at its sides; main.js takes that one
// off (pointerOff), and this one follows the mouse to every corner of the window: beside the picture, over the plates in
// the corners and over the page's menus. It is there when the game shows its own; over what is the page's, while the
// mouse is in use; in a race, for the seconds that racehud.js asks for. The welcome page keeps the system's pointer.
(root => {
  const el = document.createElement('canvas'), g = el.getContext('2d'), css = document.createElement('style');
  el.id = 'arrow'; el.hidden = true; el.width = el.height = 1; if (el.showPopover) el.popover = 'manual';
  css.textContent = `#arrow { position: fixed; inset: 0 auto auto 0; margin: 0; border: 0; padding: 0; background: none; overflow: visible; pointer-events: none; z-index: 2147483001; transform-origin: 0 0; will-change: transform }
    #arrow::backdrop { display: none }
    html.arrow, html.arrow * { cursor: none !important; }`;
  if (!el.showPopover) css.textContent += ' html.arrow dialog, html.arrow dialog * { cursor: auto !important; }';   // (an older browser, where nothing gets above an open menu: the system's pointer there)
  document.head.appendChild(css); document.body.appendChild(el);
  const PAGE = 'dialog, #hudkeys, #rsask, #files, #speedtest, #touch, #padkeys, button', SYSTEM = '#setup, #su-bmc, #su-vid, iframe';
  const A = root.StuntsArrow = { race: false, el, inPage: false };   // (race: wanted while driving; inPage: over something of the page's, not the game's)
  let x = -1, y = -1, mouse = false, finger = false, sys = true, last = -1e4, moved = -1e4, drawn = '', up = 0, cls = false;
  const place = () => { const d = devicePixelRatio || 1; el.style.transform = `translate(${Math.round(x * d) / d}px, ${Math.round(y * d) / d}px)`; };
  const see = e => {
    const t = e.target && e.target.closest ? e.target : null, page = !!(t && t.closest(PAGE));
    if (e.pointerType === 'touch' && page) return;   // (a finger on the page's buttons: the arrow stays where the game has it)
    moved = performance.now(); x = e.clientX; y = e.clientY; mouse = e.pointerType !== 'touch'; finger = !mouse; A.inPage = page; sys = !!(t && t.closest(SYSTEM)); if (!el.hidden) place();
  };
  for (const ev of ['pointermove', 'pointerdown', 'pointerup']) addEventListener(ev, see, true);
  document.documentElement.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') { x = -1; mouse = false; } });
  A.away = () => { mouse = false; last = -1e4; };   // (the keys, or a pad, qol.js)
  addEventListener('keydown', A.away, true);
  // Each picture: shown or not, and its art. pic: { at, w, h, mask, art } of the game's arrow, bytes (mask: 255 lets the picture
  // through), or null before the game has it; on: the game shows it; racing: a race is being driven
  A.tick = (t, pic, on, racing, rgb, dot) => {
    const own = !!pic && !sys; if (own !== cls) { cls = own; document.documentElement.classList.toggle('arrow', own); }
    const page = A.inPage && mouse; if (on || page) last = t;
    // (over an open menu of the page's, which lies above everything else on it: put there again each time one opens, the arrow showing or not)
    const n = document.querySelectorAll('dialog[open]').length;
    if (n !== up && el.showPopover) { if (el.matches(':popover-open')) el.hidePopover(); if (n) el.showPopover(); }
    up = n;
    const under = finger && (n || document.querySelector('#rsask.on') || (document.getElementById('files') || el).style.display === 'block');   // (after a finger's tap the game's stays where that was: not on top of a box of the page's, whose words it hid)
    const show = own && !under && x >= 0 && (racing ? mouse && (A.race || page) && t - moved < 3000 : page || on || t - last < 300);   // (300 ms: the game takes it off while it draws. Driving: three seconds after it last moved, wherever it lies: tapped once, on a Steam Deck's screen, it stayed for good)
    if (!show) { if (!el.hidden) el.hidden = true; return; }
    let s = dot + '|' + pic.w + '|'; for (let i = 0; i < pic.w * pic.h; i++) s += pic.mask[i] === 255 && !pic.art[i] ? '.' : (rgb[pic.art[i]] >>> 0) + ',';
    if (s !== drawn) {
      drawn = s; el.width = pic.w; el.height = pic.h; el.style.width = pic.w * dot + 'px'; el.style.height = pic.h * dot * 1.2 + 'px';
      const im = g.createImageData(pic.w, pic.h), q = new Uint32Array(im.data.buffer);
      for (let i = 0; i < q.length; i++) q[i] = pic.mask[i] === 255 && !pic.art[i] ? 0 : rgb[pic.art[i]];
      g.putImageData(im, 0, 0);
    }
    if (el.hidden) { el.hidden = false; place(); }
  };
})(self);
