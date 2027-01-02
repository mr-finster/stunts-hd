// Your copy of the game: the welcome screen, reading a stunts.zip (or the files themselves) in the browser,
// keeping the files in this browser (IndexedDB), and handing them to the game. Nothing leaves the computer.
//   StuntsSetup.load()          -> the stored files ({ NAME: Uint8Array }) or null
//   StuntsSetup.show(onReady, note, check, ready)   the welcome screen; onReady(files) when Start game is pressed, once a
//                                     good set is in (ready: one kept from last time, in from the start) (check(files):
//                               a promise, rejected with a message for the player when the set cannot run)
'use strict';
(function (root) {
  // files the game cannot start without; the rest are listed if missing but do not stop it
  // (all of Stunts 1.1's own files but the other sound cards' drivers (MT-32, PC speaker, Tandy) and the sample replay)
  const NEED = ['AD15.DRV', 'ADENG1.VCE', 'ADSKIDMS.VCE', 'ALPINE.PVS', 'CARANSX.RES', 'CARAUDI.RES', 'CARCOUN.RES', 'CARFGTO.RES', 'CARJAGU.RES', 'CARLANC.RES', 'CARLM02.RES', 'CARP962.RES', 'CARPC04.RES', 'CARPMIN.RES', 'CARVETT.RES', 'CITY.PVS', 'COUNTRY.PVS', 'CRED.RES', 'DEFAULT.TRK', 'DESERT.PVS', 'FONTDEF.FNT', 'FONTLED.FNT', 'FONTN.FNT', 'GAME.PRE', 'GAME1.P3S', 'GAME2.P3S', 'GEENG.SFX', 'MAIN.RES', 'MISC.PRE', 'OPP1.PRE', 'OPP1LOSE.PVS', 'OPP1WIN.PVS', 'OPP2.PRE', 'OPP2LOSE.PVS', 'OPP2WIN.PVS', 'OPP3.PRE', 'OPP3LOSE.PVS', 'OPP3WIN.PVS', 'OPP4.PRE', 'OPP4LOSE.PVS', 'OPP4WIN.PVS', 'OPP5.PRE', 'OPP5LOSE.PVS', 'OPP5WIN.PVS', 'OPP6.PRE', 'OPP6LOSE.PVS', 'OPP6WIN.PVS', 'SDCRED.PES', 'SDCSEL.PVS', 'SDGAME.PVS', 'SDGAME2.PVS', 'SDMAIN.PVS', 'SDMSEL.PVS', 'SDOSEL.PVS', 'SDTEDIT.PES', 'SDTITL.PVS', 'SKIDOVER.KMS', 'SKIDSLCT.KMS', 'SKIDTITL.KMS', 'SKIDVICT.KMS', 'STANSX.P3S', 'STAUDI.P3S', 'STCOUN.P3S', 'STDAANSX.PVS', 'STDAAUDI.PVS', 'STDACOUN.PVS', 'STDAFGTO.PVS', 'STDAJAGU.PVS', 'STDALANC.PVS', 'STDALM02.PVS', 'STDAP962.PVS', 'STDAPC04.PVS', 'STDAPMIN.PVS', 'STDAVETT.PVS', 'STDBANSX.PVS', 'STDBAUDI.PVS', 'STDBCOUN.PVS', 'STDBFGTO.PVS', 'STDBJAGU.PVS', 'STDBLANC.PVS', 'STDBLM02.PVS', 'STDBP962.PVS', 'STDBPC04.PVS', 'STDBPMIN.PVS', 'STDBVETT.PVS', 'STFGTO.P3S', 'STJAGU.P3S', 'STLANC.P3S', 'STLM02.P3S', 'STP962.P3S', 'STPC04.P3S', 'STPMIN.P3S', 'STVETT.P3S', 'TEDIT.PRE', 'TITLE.P3S', 'TROPICAL.PVS'];
  // and the program: GAME.EXE, or the parts the game's installer builds it from (the MCGA build)
  const PROGRAM = ['EGA.CMN', 'MCGA.HDR', 'MCGA.DIF', 'MCGA.COD'];
  const COD_11 = 48899;   // (Stunts 1.1's MCGA.COD, dated 13 March 1991)
  // the other releases, told apart by the size of their MCGA.COD (the Stunts wiki's downloads): named, when they're picked
  const OTHER = { 42978: 'Stunts 1.0 (October 1990)', 70850: '4D Sports Driving (December 1990)', 48719: '4D Sports Driving (February 1991)' };
  // (issue 10: Stunts 1.0's own file set. It has no alpine scenery, and its opponents' files are OPP1.RES to OPP6.RES,
  // not packed .PRE files; everything else it reads is on the list above. December 1990 and February 1991 have 1.1's set)
  const NEED_10 = NEED.filter(n => n !== 'ALPINE.PVS' && !/^OPP\d\.PRE$/.test(n)).concat([1, 2, 3, 4, 5, 6].map(i => `OPP${i}.RES`));
  const needOf = files => files['MCGA.COD'] && files['MCGA.COD'].length === 42978 ? NEED_10 : NEED;
  const missing = files => needOf(files).filter(n => !files[n]).concat(files['GAME.EXE'] || PROGRAM.every(n => files[n]) ? [] : PROGRAM.filter(n => !files[n]));
  const KEEP = /\.(RES|P3S|3SH|PVS|VSH|XVS|PES|ESH|PRE|FNT|TRK|RPL|DRV|VCE|SFX|KMS|PLB|TD|HIG)$|^GAME\.EXE$|^EGA\.CMN$|^MCGA\.(HDR|DIF|COD)$/;   // (what the game reads, and its program; the rest is left out. 3SH, VSH, XVS, ESH: the unpacked forms the game also takes, as added cars often come: without them it asked for the disk again and again)

  // ---- stored files (IndexedDB: survives reloads, stays on this computer) ----
  const db = () => new Promise((res, rej) => { const r = indexedDB.open('stunts-recomp', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  async function load() {
    try { const d = await db(); return await new Promise(res => { const r = d.transaction('files').objectStore('files').get('game'); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); }); }
    catch (_) { return null; }
  }
  async function store(files) { const d = await db(); await new Promise((res, rej) => { const t = d.transaction('files', 'readwrite'); t.objectStore('files').put(files, 'game'); t.oncomplete = res; t.onerror = t.onabort = () => rej(Object.assign(new Error('it could not be kept: is the disk full?'), { full: true })); }); }
  async function forget() { const d = await db(); await new Promise(res => { const t = d.transaction('files', 'readwrite'); t.objectStore('files').delete('game'); t.oncomplete = res; t.onerror = res; }); }

  // ---- the MT-32's ROMs (issue 13): your own two files, kept beside the game's (the same store, their own key) and never
  // sent anywhere. Told by their sizes: the control ROM 64 KB, the PCM ROM 512 KB; the emulator itself says whether
  // it knows them (mt32-worklet.js)
  async function loadRoms() {
    try { const d = await db(); return await new Promise(res => { const r = d.transaction('files').objectStore('files').get('mt32'); r.onsuccess = () => res(r.result && r.result.control && r.result.pcm ? r.result : null); r.onerror = () => res(null); }); }
    catch (_) { return null; }
  }
  // (files: [{ name, data }]; what is kept afterwards, both ROMs or one so far, or null when none of them is a ROM)
  async function storeRoms(files) {
    const got = {}; for (const f of files) { if (f.data.length === 65536) got.control = f.data; else if (f.data.length === 524288) got.pcm = f.data; }
    if (!got.control && !got.pcm) return null;
    const d = await db(), old = await new Promise(res => { const r = d.transaction('files').objectStore('files').get('mt32'); r.onsuccess = () => res(r.result || {}); r.onerror = () => res({}); }), now = Object.assign({}, old, got);
    await new Promise((res, rej) => { const t = d.transaction('files', 'readwrite'); t.objectStore('files').put(now, 'mt32'); t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error); });
    if (now.control && now.pcm) try { localStorage.setItem('stunts-mt32-roms', '1'); } catch (_) {}   // (for the Effects menu: its MT-32 switch shows once both are kept)
    return now;
  }

  // ---- a zip, read in the browser (stored and deflated entries; the browser's own decompressor) ----
  async function unzip(buf) {
    const u = new Uint8Array(buf), v = new DataView(buf), out = {};
    let e = u.length - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('This does not look like a zip file.');
    let p = v.getUint32(e + 16, true);
    const n = v.getUint16(e + 10, true);
    for (let i = 0; i < n; i++) {
      if (v.getUint32(p, true) !== 0x02014b50) break;
      const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), lo = v.getUint32(p + 42, true);
      const name = new TextDecoder().decode(u.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + xl + cl;
      if (name.endsWith('/') || /(^|\/)__MACOSX\//.test(name) || /(^|\/)\._/.test(name)) continue;
      const start = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true), data = u.subarray(start, start + csize);
      let bytes;
      if (method === 0) bytes = data.slice();
      else if (method === 8) bytes = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      else continue;
      out[name] = bytes;
    }
    return out;
  }
  // any folder layout: file names only, upper case (DOS); zips inside the zip are opened too
  async function collect(list) {
    const files = {}, roms = []; collect.names = [];
    const add = async (name, bytes, alone) => {
      const base = name.split(/[\\/]/).pop().toUpperCase(); collect.names.push(name.toUpperCase());
      if (base.endsWith('.ZIP')) {   // (a zip inside that can't be read is passed over: the rest may be the whole game)
        let z = null; try { z = await unzip(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)); } catch (err) { if (alone) throw err; }
        if (z) for (const [k, b] of Object.entries(z)) await add(k, b);
        return;
      }
      if (/\.ROM$/.test(base)) roms.push({ name: base, data: bytes });   // (your MT-32's, in the zip with the game)
      if (!KEEP.test(base)) return;
      // (a track or replay with a longer name than DOS had: shortened as DOS did, MONZAGRANDPRIX.TRK is MONZAG~1.TRK)
      const long = /^(.*)(\.(?:TRK|RPL))$/.exec(base);
      if (long && !/^[A-Z0-9_$~!#%&'(){}^@`\-]{1,8}$/.test(long[1])) { const b = long[1].replace(/[^A-Z0-9_]/g, '') || 'TRACK'; for (let i = 1; i < 1000; i++) { const n = b.slice(0, 7 - String(i).length) + '~' + i + long[2]; if (!files[n]) { files[n] = bytes; break; } } }
      else if (base.length <= 12) files[base] = bytes;
    };
    for (const f of list) await add(f.name, new Uint8Array(await f.arrayBuffer()), list.length === 1);   // (one zip chosen, and it can't be read: said so)
    if (roms.length) try { await storeRoms(roms); } catch (_) {}
    return files;
  }

  // ---- the welcome screen: the trailer on a widescreen TV, the title, your copy in, and the details behind links
  // (laid out like the VF1 recomp's page). Colours from the game's menu: its hazard stripes and road signs. ----
  const SIGN = {   // the main menu's four road signs, as small icons
    car: '<svg class="sg" viewBox="0 0 20 20"><circle cx="10" cy="10" r="8.5" fill="#1d3fd8"/></svg>',
    track: '<svg class="sg" viewBox="0 0 20 20"><path d="M1.6 3h16.8L10 18z" fill="#f59a1c"/></svg>',
    opp: '<svg class="sg" viewBox="0 0 20 20"><path d="M6.5 1.5h7l5 5v7l-5 5h-7l-5-5v-7z" fill="#d81818"/></svg>',
    opt: '<svg class="sg" viewBox="0 0 20 20"><rect x="2" y="2" width="16" height="16" fill="#2f8f3a"/></svg>',
    sup: '<svg class="sg" viewBox="0 0 20 20"><path d="M10 1l9 9-9 9-9-9z" fill="#e8c21a"/></svg>',
    src: '<svg class="sg" viewBox="0 0 20 20"><rect x="1.5" y="1.5" width="17" height="17" fill="#2b2b2b"/><path d="M8 6.5 4.5 10 8 13.5M12 6.5l3.5 3.5-3.5 3.5" fill="none" stroke="#fff" stroke-width="1.8"/></svg>',   // (a dark sign with code brackets: the source on GitHub)
    play: '<svg class="sg" viewBox="0 0 20 20"><rect x="1.5" y="1.5" width="17" height="17" fill="#1d3fd8"/><path d="M7.5 5.5l6.5 4.5-6.5 4.5z" fill="#fff"/></svg>',   // (an information sign: the trailer)
    log: '<svg class="sg" viewBox="0 0 20 20"><rect x="2" y="3" width="16" height="14" fill="#ececec"/><path d="M5 7.5h10M5 12.5h7" stroke="#333" stroke-width="2"/></svg>',   // (a notice board: the changelog)
    quit: '<svg class="sg" viewBox="0 0 20 20"><path d="M10 2.5v7" stroke="#e04040" stroke-width="2.6" stroke-linecap="round"/><path d="M5.6 5.4a6.4 6.4 0 1 0 8.8 0" fill="none" stroke="#e04040" stroke-width="2.6" stroke-linecap="round"/></svg>',   // (a power sign: the app's Quit)
    all: '<svg class="sg" viewBox="0 0 20 20"><rect x="2" y="2" width="7" height="7" fill="#1d3fd8"/><rect x="11" y="2" width="7" height="7" fill="#f59a1c"/><rect x="2" y="11" width="7" height="7" fill="#2f8f3a"/><rect x="11" y="11" width="7" height="7" fill="#d81818"/></svg>'
  };
  // the More ports menu at the top right: this port and the others. The others' icons are inline: this page is
  // cross-origin isolated, so it can't show images from another site.
  const PORTS = [
    { name: 'Virtua Fighter', about: '1993 arcade fighter, for Windows, Mac and Steam Deck', url: 'https://vf1-recomp.pages.dev/',
      icon: 'data:image/webp;base64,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' },
    { name: 'Virtua Fighter 2', about: '1994 arcade fighter, for Windows, Mac and Steam Deck', url: 'https://vf2-recomp.pages.dev/',
      icon: 'data:image/webp;base64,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' },
    { name: 'Virtua Fighter 3', about: '1996 arcade fighter, for Windows, Mac and Steam Deck', url: 'https://vf3-recomp.pages.dev/',
      icon: 'data:image/webp;base64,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' },
    { name: 'Virtua Fighter 4', about: '2001 arcade fighter, for Windows, Mac, Linux and Steam Deck', url: 'https://vf4-recomp.pages.dev/',
      icon: 'data:image/png;base64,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' },
    { name: 'Alex Kidd in Miracle World', about: '1986 Master System classic, for Windows, Mac, Linux, Android and your browser', url: 'https://akmw40.pages.dev/',
      icon: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAABGklEQVR42u2b0Q3DIAxEoeoYXaKzJIN0lAxCZukS3cP5rpGMUOykNO8+U5GIJ9/VgMgiSZKpJY2tl/nrLV1cALg6gHv9SEdCHnyKaj5rpgIAAICvDFganpexZ6g8//5QAQAAgN0HtLSvL8hquLhHjFABAABAaAb4ej4+E6gAAAAgMgOy83ZB633eGYEFAEAGnNvL9473/j4WAAAZsM+zlSeLGjB1fmBV75/pA7AAAH55LeC9vo/2PBUAAADE7gdUfUBnL6/HR+8ZYgEAkAG+Uq18mjvPBUqhAgAAgCutBc4+K8QCACADfHX0OQEVAAAAHJ0BQgUAAAD/o1zfG7Tv2AyniTtDWAAAZgYU+49d37EZTc8HFQAAABjaAEU5S38S5n3CAAAAAElFTkSuQmCC' },
    { name: 'Miyoo N64 Ports', about: 'N64 classics, for the Miyoo Mini handhelds', url: 'https://miyoo-n64.pages.dev/',
      icon: 'data:image/webp;base64,UklGRtwCAABXRUJQVlA4INACAACQDwCdASpQAFAAPj0ci0QiIaESnAYYIAPEtIM4FYMKQ7EkGGvzDVT42fROz+fTXsE/rT1lDdLHDSt4lLpbNEi9l4PWzt2zxyV9I/0/P+dfNSACr2DqPYgl47/8tScxFzbPplpQdTdkg82NqCUV9wdJLUwvD6HIf7KVdyghqgYXLB9zZgiAAP79KneiJCDydtCrjZQpOwT5ksnh3F/36ZWur5cnAiC3uiN/sR/4IJ6PwAraQd9sv6QZDByWOP/gapsdCbR9cTzASCGjHJQLq+ZXEmQrW9zCPJZvFV3DPKI9LGYimZZ6hravcE0Tsp1eRua9ba6Saq3LTRPlAGQoWzg6/DUpxI5gS+9LRyMNPsBw1TDqrdBxlj6Zu/su9aJfKumBl1NY3KK/Aw5pGZ9G/EdxOV2WScMh+I041DXqGoVoU2lwhConAEFCZo0Ukv55XHHZIriYME7m1/Z7RUteVhnQWU723t+VeA5oCRz8G327Itkq+dN+WQ/8h2xuCkGYvyPMx4t7Iy6peuatY8b5ofrHFXe4N9PFNtdE25ATpatGZDUsOmFlMamrURKU22au6l9n1VexWJGYvMFDoOpmYH/o1osA/+BkraHFYtQGQdA9rCzfJhISc6PHs89RoRhwuCRm9NcFjqGeoe9kakTHTfUn3q9XeYLAQ0r+fwcFnQBXk3i4XxSGMM/hVqyt6IbQ1ymipr9e4UgQ0aFe18WSov+bivpxQQh4kfoqKcGcZ6soXGtzXntvgbPTmT/byZ4SvNO6yjVwFeO919PiH9EGj5Ue0HRbxovI9Zo97n/7ZQtttzxbYe63ZerugLmgN9LX0puPC5V6QuJVzWTpP2/A2FfLMtZ5TGOtFJpyL0xh+wQyiWDdO8SjwZTvfpQLt0ZrVfiiuu9G8Sg+ruW6R6dCYlP2/g+sTwonbKOuYjlti9veewzOGXOYwEXE8jputUSxsAA=' }
  ];
  const portRow = p => p.url
    ? `<li><a href="${p.url}"><img src="${p.icon}" alt="" width="40" height="40"><span><b>${p.name}</b>${p.about}</span></a></li>`
    : `<li><div class="prow"><img src="${p.icon}" alt="" width="40" height="40"><span><b>${p.name}</b>${p.about}</span></div></li>`;
  // a skyline behind the TV, drawn for this page in the menu's low-poly style: far peaks with snow, near hills
  const FAR = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="160" viewBox="0 0 1200 160"><path d="M0 160 L0 48 106 29 128 88 148 72 173 25 178 90 206 33 222 46 338 92 469 25 693 91 778 92 838 68 886 24 918 46 1069 23 1127 89 1200 48 L1200 160Z" fill="#16224a"/><path d="M106 29 L76 34 L109 33 L112 46Z" fill="#2c3d72"/><path d="M173 25 L166 38 L174 36 L174 43Z" fill="#2c3d72"/><path d="M206 33 L198 49 L208 46 L210 37Z" fill="#2c3d72"/><path d="M469 25 L432 44 L500 40 L532 43Z" fill="#2c3d72"/><path d="M886 24 L873 36 L890 34 L895 30Z" fill="#2c3d72"/><path d="M1069 23 L1027 29 L1077 28 L1085 41Z" fill="#2c3d72"/></svg>';
  const NEAR = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="160" viewBox="0 0 1200 160"><path d="M0 160 L0 115 241 107 271 121 325 126 400 106 414 122 623 105 661 123 888 110 1137 119 1200 115 L1200 160Z" fill="#0d1631"/></svg>';
  const svg = t => `url("data:image/svg+xml,${encodeURIComponent(t)}")`;
  const CSS = `
  #setup { --ground: #070a16; --line: #2a3150; --ink: #f1efe8; --muted: #a9adc2; --dim: #747a96; --yel: #fff721; --yel2: #fffa6b;
    --px: system-ui, -apple-system, "Segoe UI", sans-serif;
    position: fixed; inset: 0; z-index: 10; overflow: auto; overflow-x: hidden; cursor: auto; color: var(--ink); background: var(--ground);
    font: 17px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif; color-scheme: dark; }
  #setup *, #setup *::before { box-sizing: border-box; }
  #setup .sky { position: fixed; inset: 0; pointer-events: none;
    background: radial-gradient(ellipse 80% 55% at 50% 34%, rgba(60,140,252,.17), transparent 70%), linear-gradient(#0a1230, var(--ground) 60%); }
  #setup main { position: relative; min-height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center;
    text-align: center; padding: 24px 16px; }
  @keyframes su-rise { from { opacity: 0; transform: translateY(22px); } to { opacity: 1; transform: none; } }
  @keyframes su-fade { from { opacity: 0; } to { opacity: 1; } }

  /* the trailer playing, its corners rounded; hills drift past behind it */
  #setup .tv { position: relative; margin: clamp(18px, 4.5vh, 48px) 0; width: min(1000px, 100%, max(300px, (100vh - 540px) * 1.78, 30vw)); animation: su-rise .9s cubic-bezier(.2,.7,.3,1) .2s backwards; }
  #setup .tv { isolation: isolate; }
  #setup .hills { position: absolute; z-index: -1; left: 50%; top: 40%; width: 100vw; height: 160px; transform: translateX(-50%); pointer-events: none; opacity: .6;
    -webkit-mask-image: linear-gradient(90deg, transparent, #000 25%, #000 75%, transparent); mask-image: linear-gradient(90deg, transparent, #000 25%, #000 75%, transparent); }
  #setup .hills i { position: absolute; inset: 0; background-repeat: repeat-x; background-position: 0 100%; animation: su-pan 100s linear infinite; }
  #setup .hills .far { background-image: ${svg(FAR)}; opacity: .9; }
  #setup .hills .near { background-image: ${svg(NEAR)}; animation-duration: 50s; }
  #setup .hills::after { content: ""; position: absolute; left: 0; right: 0; top: 100%; height: 240px; background: linear-gradient(#0d1631, transparent); }
  @keyframes su-pan { to { background-position: -1200px 100%; } }
  #setup .set { position: relative; }
  #setup .scr { position: relative; aspect-ratio: 16 / 9; overflow: hidden; background: #000; border-radius: 14px; }
  #setup .scr video, #setup .scr img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
  #setup #su-tvbtn { position: absolute; inset: 0; z-index: 2; border: 0; padding: 0; background: transparent; cursor: pointer; }
  #setup .idle { position: absolute; inset: 0; display: grid; place-items: center; font: 800 clamp(16px, 3vw, 28px) var(--px); color: var(--yel);
    background: #000; }
  #setup .drophint { position: absolute; inset: 0; display: none; place-items: center; z-index: 2; background: rgba(0,0,0,.78);
    border: clamp(8px, 1.6vw, 14px) solid; border-image: repeating-linear-gradient(-45deg, var(--yel) 0 14px, #111 14px 28px) 14;
    font: 700 clamp(15px, 2.6vw, 22px)/1.5 var(--px); color: #fff; }
  #setup.over .drophint { display: grid; }

  #setup h1 { position: relative; margin: 0; line-height: 0; animation: su-rise .7s cubic-bezier(.2,.7,.3,1) .1s backwards; }
  #setup h1 img { display: block; width: clamp(240px, 42vw, 460px); height: auto; filter: drop-shadow(3px 4px 0 rgba(0,0,0,.55)); }
  /* a little HD tucked under the logo's U, in the game's letters and the logo's yellow, as on the trailer's end frame
     (logo.webp is 1000x244: the notch under the U's right side, against the N's leg, at x 475, y 184; sized and placed
     by the logo's own width) */
  #setup h1 .hd { position: absolute; left: 47.5%; top: 75.4%; font: 900 italic calc(clamp(240px, 42vw, 460px) * .05)/1 var(--px);
    color: #f2f714; text-shadow: 3px 4px 0 rgba(0,0,0,.55); white-space: nowrap; }
  #setup .aka { margin: 8px 0 0; font-size: .74rem; letter-spacing: .14em; text-transform: uppercase; color: var(--dim); animation: su-fade 1s ease .2s backwards; }
  #setup .ver { margin: 10px 0 0; font-size: .86rem; font-weight: 600; color: var(--ink); animation: su-fade 1s ease .3s backwards; }
  /* (in front of the hills behind the trailer: on a short screen, a phone's, they reached down past it, over the buttons) */
  #setup .cta { position: relative; z-index: 1; margin-top: 0; display: flex; gap: .7rem; justify-content: center; flex-wrap: wrap; animation: su-rise .7s cubic-bezier(.2,.7,.3,1) .5s backwards; }
  #setup .btn { display: inline-flex; align-items: center; gap: .6rem; cursor: pointer; border: 0; border-radius: 999px; padding: .8rem 1.5rem;
    font: 700 1.02rem system-ui, sans-serif; color: #111; background: var(--yel); text-decoration: none; transition: background .18s, box-shadow .18s; }
  #setup .btn .ico { width: 1.1em; height: 1.1em; flex: none; margin-left: -.2rem; }
  #setup .btn:hover { background: var(--yel2); }
  #setup .btn:focus-visible, #setup .lnk:focus-visible, #setup .cta .again:focus-visible { outline: 2px solid var(--yel); outline-offset: 3px; }
  #su-tvbtn:focus-visible { outline: 2px solid var(--yel); outline-offset: -5px; }   /* (inside: the screen's edge cuts off what is outside it) */
  #setup .cta { flex-direction: column; align-items: center; }
  #setup .cta [hidden] { display: none; }
  /* the desktop app's downloads: beside the browser button, its platforms in a panel (GitHub's latest release) */
  /* two ways to play, side by side: here in the browser, or the app; each says which it is underneath */
  #setup .cta .row { display: flex; gap: 1rem; justify-content: center; align-items: flex-start; flex-wrap: wrap; }
  #setup .cta .way { display: flex; flex-direction: column; align-items: center; gap: .45rem; }
  #setup .cta .cap { font-size: .8rem; color: var(--muted); }
  #setup .cta .or { align-self: flex-start; line-height: 3.1rem; font-size: .86rem; color: var(--dim); }
  @media (max-width: 520px) { #setup .cta .row { flex-direction: column; align-items: center; gap: .5rem; } #setup .cta .or { line-height: 1.4; align-self: center; } }
  #setup .btn.alt { color: var(--ink); background: transparent; box-shadow: inset 0 0 0 2px var(--line); }
  #setup .btn.alt:hover, #setup .info.open .btn.alt { background: rgba(255,255,255,.06); box-shadow: inset 0 0 0 2px var(--yel); }
  #setup .cta .info .pop.dl { width: 290px; }
  #setup .pop.dl ul { padding: .9rem 0 0; }
  #setup .pop.dl li { padding: 0; }
  #setup .pop.dl li::before { display: none; }
  #setup .pop.dl li a { display: flex; align-items: center; gap: .6rem; padding: .45rem 0; color: var(--ink); text-decoration: none; border-bottom: 1px solid rgba(255,255,255,.06); }
  #setup .pop.dl li a:hover { color: var(--yel); }
  #setup .pop.dl li a small { margin-left: auto; color: var(--dim); }
  #setup .pop p a, #setup .pop ol a { color: var(--ink); text-underline-offset: 3px; text-decoration-color: var(--yel); }
  #setup .pop p a:hover, #setup .pop ol a:hover { color: var(--yel); }
  #setup .pop.dl p a { color: var(--muted); }
  #setup .pop.dl li a .ico { width: 16px; height: 16px; flex: none; color: var(--yel); }
  #setup .cta .again { cursor: pointer; font-size: .82rem; color: var(--dim); text-decoration: underline; text-underline-offset: 3px; }
  #setup .cta .again:hover { color: var(--ink); }
  #setup .status { margin-top: .9rem; max-width: 36em; font-size: .92rem; color: var(--muted); }
  #setup .status:empty { display: none; }
  #setup .status .ok { color: #7fe39a; } #setup .status .bad { color: #ff8a7a; }
  #setup .status .btn { margin-top: .9rem; }

  #setup .more { position: relative; z-index: 3; margin-top: 1.5rem; display: flex; justify-content: center; flex-wrap: wrap; gap: .15rem 1rem;
    animation: su-rise .7s cubic-bezier(.2,.7,.3,1) .6s backwards; }
  #setup .info { position: relative; }
  #setup .info.open, #setup .info:hover { z-index: 5; }   /* (its panel over the links after it in the row: on a phone they showed through it) */
  #setup .info::before { content: ""; position: absolute; left: 0; right: 0; bottom: 100%; height: 12px; }
  #setup .lnk { display: inline-flex; align-items: center; gap: .45rem; padding: .3rem .35rem; border: 0; background: transparent; cursor: pointer;
    font: 600 .9rem system-ui, sans-serif; color: var(--muted); text-decoration: underline; text-decoration-color: var(--line);
    text-underline-offset: 4px; text-decoration-thickness: 1.5px; transition: color .18s, text-decoration-color .18s; }
  #setup .lnk .sg { width: 1.05em; height: 1.05em; flex: none; }
  #setup .lnk:hover, #setup .info.open .lnk { color: #fff; text-decoration-color: var(--yel); }
  /* Watch: the trailer with sound, from YouTube, over the page */
  #su-vid { position: fixed; inset: 0; z-index: 2147483000; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 16px;
    background: rgba(2,3,12,.88); -webkit-backdrop-filter: blur(4px); backdrop-filter: blur(4px); cursor: pointer; }
  #su-vid .yt { position: relative; width: min(1700px, 100%, calc((100vh - 150px) * 16 / 9)); aspect-ratio: 16 / 9; border-radius: 10px; overflow: hidden;
    background: #000; box-shadow: 0 30px 80px rgba(0,0,0,.7); cursor: auto; }
  #su-vid iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
  #su-vid .x { position: absolute; top: 14px; right: 16px; width: 36px; height: 36px; border-radius: 50%; border: 0; cursor: pointer;
    background: rgba(255,255,255,.1); color: #fff; font: 600 1.2rem/36px system-ui, sans-serif; }
  #su-vid .x:hover { background: rgba(255,255,255,.2); }
  #su-vid .ytlink { margin-top: 14px; font: 14px system-ui, sans-serif; color: rgba(255,255,255,.6); text-decoration: none; cursor: pointer; }
  #su-vid .ytlink:hover { color: #fff; }
  #setup .pop { position: absolute; bottom: calc(100% + 10px); left: 50%; width: min(380px, calc(100vw - 32px)); max-height: min(72vh, 560px);
    overflow-y: auto; overscroll-behavior: contain; padding: 0 0 1rem; text-align: left; background: #0e1226; border-radius: 4px;
    box-shadow: 0 24px 60px rgba(0,0,0,.7), inset 0 0 0 1px rgba(255,255,255,.08);
    opacity: 0; visibility: hidden; transform: translateX(-50%) translateY(6px); transition: opacity .18s, transform .18s, visibility .18s; }
  #setup .pop.wide { width: min(440px, calc(100vw - 32px)); }
  #setup .info.open .pop { opacity: 1; visibility: visible; transform: translateX(-50%); }
  @media (hover: hover) { #setup .info:hover .pop { opacity: 1; visibility: visible; transform: translateX(-50%); } }
  /* headings as the trailer's captions: white game-style letters in a black box, a yellow line under */
  #setup .pop h2 { margin: 0 0 .8rem; padding: .85rem 1.1rem .75rem; background: #000; font: 800 1.02rem/1.4 var(--px); color: #fff; }
  #setup .pop h3 { margin: 1rem 1.1rem .35rem; font: 800 .7rem var(--px); color: var(--yel); text-transform: uppercase; letter-spacing: .08em; }
  #setup .pop p, #setup .pop ul, #setup .pop ol, #setup .pop .keys { margin: 0 1.1rem; font-size: .86rem; line-height: 1.5; color: var(--muted); }
  #setup .pop p + p { margin-top: .5rem; }
  #setup .pop ul + p { margin-top: .9rem; }
  /* the desktop app's own front page: the logo and two steps, nothing else (no trailer, other ports, support or source
     links: About has those); Keys and About in a small line under them */
  #setup.app .aka, #setup.app .ver, #setup.app .tv, #setup.app .ports, #setup.app .cta, #setup.app .more .info:not(.keep), #setup.app .status:empty { display: none; }
  #setup.app main { padding-top: 9vh; }
  #setup.app h1 { margin-bottom: 34px; }
  #setup .steps { display: none; list-style: none; margin: 0 auto; padding: 0; max-width: 460px; text-align: left; }
  #setup.app .steps { display: block; }
  #setup .steps li { display: flex; align-items: center; gap: 16px; padding: 16px 0; border-top: 1px solid rgba(255,255,255,.08); }
  #setup .steps li:first-child { border-top: 0; }
  #setup .steps .n { flex: none; width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; font: 700 1rem/1 inherit; color: #070a16; background: var(--yel); }
  #setup .steps li.off .n { background: var(--dim); }
  #setup .steps li.done .n { background: #3ecf6a; font-size: 1.15rem; }   /* (your game is in: a tick for its number) */
  #setup .steps .pick { display: flex; flex-direction: column; gap: 8px; margin-left: auto; }
  #setup .steps .pick .btn { justify-content: center; }
  #setup .steps .t { flex: 1; min-width: 0; }
  #setup .steps .t b { display: block; color: var(--ink); font-size: 1rem; }
  #setup .steps .t small { display: block; margin-top: 3px; color: var(--muted); font-size: .8rem; line-height: 1.4; }
  #setup .steps .btn { flex: none; }
  #setup .steps li.off .btn { opacity: .35; pointer-events: none; }
  #setup .steps label { display: inline-flex; align-items: center; gap: .4rem; margin: 8px 14px 0 0; color: var(--muted); font-size: .8rem; cursor: pointer; }
  #setup .steps input[type=checkbox] { accent-color: var(--yel); width: 14px; height: 14px; }
  #setup.app .more { margin-top: 28px; }
  /* the changelog's older versions: a line each that opens */
  #setup .pop details { margin: .55rem 1.1rem 0; padding-top: .5rem; border-top: 1px solid rgba(255,255,255,.08); }
  #setup .pop details summary { cursor: pointer; list-style: none; font-size: .86rem; font-weight: 700; color: var(--ink); }
  #setup .pop details summary::-webkit-details-marker { display: none; }
  #setup .pop details summary::after { content: "+"; float: right; color: var(--muted); }
  #setup .pop details[open] summary::after { content: "−"; }
  #setup .pop details.closing summary::after { content: "+"; }
  #setup .pop details ul { margin: 0; padding-top: .4rem; overflow: hidden; }   /* (the next version's heading in the changelog, apart from the list above it) */
  #setup .pop b { color: var(--ink); }
  #setup .pop ul, #setup .pop ol { list-style: none; padding: 0; }
  #setup .pop li { position: relative; padding-left: 1rem; margin-top: .45rem; }
  #setup .pop li:first-child { margin-top: 0; }
  #setup .pop ul li::before { content: ""; position: absolute; left: 0; top: .55em; width: 6px; height: 6px; background: var(--yel); }
  #setup .pop ol { counter-reset: n; }
  #setup .pop ol li { padding-left: 1.4rem; counter-increment: n; }
  #setup .pop ol li::before { content: counter(n); position: absolute; left: 0; top: 0; font: 800 .8rem/calc(.86rem * 1.5) var(--px); color: var(--yel); }
  #setup .pop code { font: 500 .78rem ui-monospace, Menlo, monospace; color: var(--ink); background: #05070f; border-radius: 3px; padding: .05rem .35rem; }
  /* (keys and gamepad: one under the other, side by side where there is room; the gamepad's table all of it in the same two columns) */
  #setup .pop #su-pads { margin-top: 1.1rem; }
  #setup .keys.pad { grid-template-columns: 8.4rem 1fr; }
  @media (min-width: 1100px) { #setup .pop.two { width: 880px; display: grid; grid-template-columns: 1fr 1fr; } #setup .pop #su-pads { margin: 0; box-shadow: inset 1px 0 0 rgba(255,255,255,.08); } }
  #setup .keys { display: grid; grid-template-columns: max-content 1fr; gap: .4rem .9rem; align-items: baseline; }
  #setup kbd { font: 700 .72rem ui-monospace, Menlo, monospace; background: #e9e4d6; color: #111; border-radius: 3px; padding: .05rem .4rem;
    box-shadow: 0 2px 0 #8c877a; white-space: nowrap; }
  #setup .note { max-width: 42em; margin-top: 1.4rem; font-size: .72rem; line-height: 1.55; color: var(--dim); text-wrap: pretty; animation: su-fade 1s ease 1s backwards; }
  #setup .note a { color: var(--muted); }
  #setup input[type=file] { display: none; }
  @media (max-width: 520px) { #setup { font-size: 16px; } #setup .lnk { font-size: .84rem; padding-inline: .15rem; } }

  /* More ports: a pill at the top right whose panel drops down, like the links' panels below */
  #setup .ports { position: absolute; top: 14px; right: 16px; z-index: 4; text-align: left; animation: su-fade 1s ease .4s backwards; }
  #setup .ports .lnk { padding: .4rem .75rem .4rem .6rem; border-radius: 999px; text-decoration: none; background: rgba(14,18,38,.65);
    box-shadow: inset 0 0 0 1px var(--line); }
  #setup .ports .lnk:hover, #setup .ports .info.open .lnk { box-shadow: inset 0 0 0 1px var(--yel); }
  #setup .ports .chev { width: .7em; height: .7em; flex: none; transition: transform .18s; }
  #setup .ports .info.open .chev { transform: rotate(180deg); }
  #setup .ports .info::before { bottom: auto; top: 100%; }
  #setup .ports .pop { top: calc(100% + 10px); bottom: auto; left: auto; right: 0; width: min(340px, calc(100vw - 32px)); padding: .45rem 0; transform: translateY(-6px); }
  #setup .ports .info.open .pop { transform: none; }
  @media (hover: hover) { #setup .ports .info:hover .pop { transform: none; } #setup .ports .info:hover .chev { transform: rotate(180deg); } }
  /* a phone: the links' panels as on the VF1 page, across the screen 16px in from each side and centred top to bottom
     (above its link, a panel off to one side ran off the screen's edge); the More ports menu still drops from its corner */
  @media (max-width: 1000px) {
    #setup .more .pop, #setup .more .pop.wide { position: fixed; left: 16px; right: 16px; width: auto; top: 50%; bottom: auto; max-height: 80vh; transform: translateY(calc(-50% + 6px)); }
    #setup .more .info.open .pop { transform: translateY(-50%); }
    /* (with a mouse too, only a click opens one: a panel opened by hovering covered the links, and took the click) */
    #setup .more .info:not(.open):hover .pop { opacity: 0; visibility: hidden; }
  }
  #setup .pop .plist { margin: 0; }
  #setup .pop .plist li { padding: 0; margin: 0; }
  #setup .pop .plist li::before { display: none; }
  #setup .plist a, #setup .plist .prow { display: flex; align-items: center; gap: .8rem; padding: .55rem 1.1rem; color: var(--muted);
    text-decoration: none; font-size: .84rem; line-height: 1.35; }
  #setup .plist a:hover, #setup .plist a:focus-visible { background: rgba(255,255,255,.06); outline: none; }
  #setup .plist img { width: 40px; height: 40px; flex: none; border-radius: 9px; }
  #setup .plist b { display: block; font-size: .95rem; }
  @media (max-width: 520px) { #setup main { padding-top: 64px; } }
`;
  const HTML = `
  <div class="sky"></div>
  <main>
    <nav class="ports" aria-label="More ports"><span class="info"><button class="lnk" aria-expanded="false">${SIGN.all}More ports<svg class="chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <div class="pop">
        <ul class="plist">${PORTS.map(portRow).join('')}</ul>
      </div></span></nav>
    <h1><img src="logo.webp" alt="STUNTS HD" width="1000" height="245"><span class="hd" aria-hidden="true">HD</span></h1>
    <p class="aka">Also known as 4D Sports Driving</p>
    <p class="ver">The 1990 original, recompiled in <b style="color: var(--yel)">HD widescreen</b>: play in your browser or on desktop</p>
    <div class="tv">
      <div class="hills"><i class="far"></i><i class="near"></i></div>
      <div class="set">
        <div class="scr" id="su-scr">
          <div class="idle">STUNTS HD</div>
          <video id="su-tv" poster="media/poster.jpg" muted loop playsinline autoplay preload="auto"></video><button id="su-tvbtn" aria-label="Watch the trailer with sound"></button>
          <div class="drophint">DROP YOUR<br>STUNTS.ZIP</div>
        </div>
      </div>
    </div>
    <div class="cta">
      <div class="row">
      <div class="way">
      <label class="btn" for="su-file" role="button" tabindex="0"><svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M6 3.5v13l10.5-6.5z" fill="currentColor"/></svg>Play in your browser</label>
      <button class="btn" id="su-start" hidden><svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M6 3.5v13l10.5-6.5z" fill="currentColor"/></svg>Start game</button>
        <small class="cap">Pick your Stunts zip: it stays on your computer</small>
      <label class="again" for="su-file" role="button" tabindex="0" hidden>or use a different copy</label>
      </div>
      <span class="or">or</span>
      <div class="way">
      <span class="info"><button class="btn alt" aria-expanded="false"><svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3v10M5.5 8.5 10 13l4.5-4.5M3 13v3.5h14V13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>Download for desktop</button>
        <div class="pop dl"><h2>Desktop app</h2><ul><li><a href="https://github.com/mr-finster/stunts-hd/releases/latest/download/Stunts-HD-mac-universal.zip"><svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3v10M5.5 8.5 10 13l4.5-4.5M3 13v3.5h14V13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>macOS <small>Apple Silicon and Intel</small></a></li><li><a href="https://github.com/mr-finster/stunts-hd/releases/latest/download/Stunts-HD-win-x64.zip"><svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3v10M5.5 8.5 10 13l4.5-4.5M3 13v3.5h14V13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>Windows <small>x64</small></a></li><li><a href="https://github.com/mr-finster/stunts-hd/releases/latest/download/Stunts-HD-win-arm64.zip"><svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3v10M5.5 8.5 10 13l4.5-4.5M3 13v3.5h14V13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>Windows <small>ARM</small></a></li><li><a href="https://github.com/mr-finster/stunts-hd/releases/latest/download/Stunts-HD-linux-x86_64.AppImage"><svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3v10M5.5 8.5 10 13l4.5-4.5M3 13v3.5h14V13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>Linux <small>x64 AppImage</small></a></li><li><a href="https://github.com/mr-finster/stunts-hd/releases/latest/download/Stunts-HD-linux-arm64.AppImage"><svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3v10M5.5 8.5 10 13l4.5-4.5M3 13v3.5h14V13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>Linux <small>ARM AppImage</small></a></li><li><a href="https://github.com/mr-finster/stunts-hd/releases/latest/download/Stunts-HD-linux-x64.tar.gz"><svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3v10M5.5 8.5 10 13l4.5-4.5M3 13v3.5h14V13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>Steam Deck <small>Game Mode too</small></a></li></ul><p style="margin-top:.7rem"><small>Needs your own copy of Stunts, as here. <a href="https://github.com/mr-finster/stunts-hd/releases/latest" target="_blank" rel="noopener">Release notes</a></small></p></div></span>
        <small class="cap">App for macOS, Windows, Linux and Steam Deck</small>
      </div>
      </div>
      <button class="btn" id="su-open" hidden><svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M2.5 5.5v10h15v-8H9.5l-2-2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>Open your Stunts folder</button>
    </div>
    <input type="file" id="su-file" accept=".zip,application/zip,application/x-zip-compressed,application/x-zip,application/octet-stream" multiple>
    <div class="status" id="su-status"></div>
    <ol class="steps" id="su-steps">
      <li><span class="n">1</span><span class="t"><b>Open your Stunts folder or zip</b><small>Your own copy of Stunts. It's read here, never uploaded.</small></span><span class="pick"></span></li>
      <li class="off"><span class="n">2</span><span class="t"><b>Play</b><small id="su-mine">Once your game is in.</small>
        <label><input type="checkbox" id="su-full">Fullscreen</label><label><input type="checkbox" id="su-skip">Skip this screen next time</label></span></li>
    </ol>

    <nav class="more" aria-label="More about it">
      <span class="info"><a class="lnk" id="su-watch" href="https://youtu.be/-K3rg_czeVo" target="_blank" rel="noopener">${SIGN.play}Watch</a></span>
      <span class="info"><button class="lnk" aria-expanded="false">${SIGN.car}Features</button>
        <div class="pop">
          <h2>Features</h2>
          <ul>
            <li><b>The game's own code,</b> recompiled from your copy in this browser: the same physics, cars and opponents.</li>
            <li><b>HD 3D in widescreen,</b> smooth at any refresh rate.</li>
            <li><b>OG mode:</b> press <kbd>H</kbd> for the 1990 look, at any time.</li>
            <li><b>Locked chase cam,</b> now the default.</li>
            <li><b>Cars in HD 3D,</b> crumpling when they crash, and 3D explosions.</li>
            <li><b>Unlimited draw distance,</b> car shadows, tyre marks, water reflections and ripples.</li>
            <li><b>Light and weather</b> of your choice: sunset, night, rain, snow and more, in the Effects menu (<kbd>E</kbd>).</li>
            <li><b>Ghost car:</b> race your best lap, kept for every track.</li>
            <li><b>Random tracks</b> in six styles, each with a link to send to a friend. Press <kbd>R</kbd> in the track menu.</li>
            <li><b>Share tracks:</b> Share in the track menu, as a short message or a <code>.TRK</code> file.</li>
            <li><b>3D track preview:</b> drag to turn it, scroll to zoom.</li>
            <li><b>Instant restart</b> with <kbd>R</kbd>, and your camera kept from race to race.</li>
            <li><b>A cleaner HUD</b> with the track's record, and the original's music and sounds on a richer sound card, or as the AdLib played them in 1990.</li>
            <li><b>Your own tracks:</b> drop <code>.TRK</code> files on the game at any time.</li>
            <li><b>Your own cars:</b> add-on cars in your zip show up in the car select.</li>
            <li><b>Keyboard or gamepad.</b></li>
          </ul>
          <h3>ORIGINAL GAME FIXES</h3>
          <ul>
            <li><b>Tunnel roofs</b> show from outside too; the original drew them only from inside.</li>
            <li><b>No demo</b> starting by itself while you sit in the menus.</li>
          </ul>
        </div></span>
      <span class="info"><button class="lnk" aria-expanded="false">${SIGN.track}How to play</button>
        <div class="pop">
          <h2>How to play</h2>
          <h3>YOU NEED</h3>
          <ol>
            <li>Find your Stunts folder: the one with <code>STUNTS.EXE</code>, <code>GAME1.P3S</code>, <code>MAIN.RES</code> and friends (Stunts 1.1).</li>
            <li><b>Which copy?</b> Stunts 1.1: its <code>MCGA.COD</code> is ${COD_11.toLocaleString('en')} bytes, dated 13 March 1991. <span class="su-vers">4D Sports Driving (the European release) and other versions don't run yet.</span></li>
            <li><b>New to Stunts?</b> You need your own copy of Stunts. To learn more about the game and its community, visit <a href="https://zak.stunts.hu/" target="_blank" rel="noopener">ZakStunts</a> or the <a href="https://wiki.stunts.hu/" target="_blank" rel="noopener">Stunts Wiki</a>.</li>
            <li>Already have it as a zip? Use that as it is. If not, zip the whole folder. Any layout works: files in subfolders, or loose at the top.</li>
            <li><b>Your tracks too:</b> any <code>.TRK</code> tracks (and <code>.RPL</code> replays) in the zip show up in the game's track menu.</li>
          </ol>
          <h3>STAYS ON YOUR COMPUTER</h3>
          <p>Your files are read here and kept in this browser for next time, never sent anywhere. Tracks you build and replays you save are kept here too.</p>
        </div></span>
      <span class="info"><button class="lnk" aria-expanded="false">${SIGN.opt}Keys</button>
        <div class="pop wide two"><div>
          <h2>Keys</h2>
          <div class="keys">
            <span><kbd>↑</kbd> <kbd>↓</kbd> <kbd>←</kbd> <kbd>→</kbd></span><span>Accelerate, brake, steer</span>
            <span><kbd>A</kbd> <kbd>Z</kbd></span><span>Gear up, down (manual gearbox)</span>
            <span><kbd>C</kbd></span><span>Change camera: in car, high, chase, TV</span>
            <span><kbd>T</kbd></span><span>Watch your opponent instead, and back (when racing one)</span>
            <span><kbd>H</kbd></span><span>HD mode or OG mode</span>
            <span><kbd>G</kbd></span><span>Ghost car on and off (once you have a best lap)</span>
            <span><kbd>V</kbd></span><span>3D for glasses in a race: red and cyan, side by side, off</span>
            <span><kbd>D</kbd></span><span>Dashboard on and off</span>
            <span><kbd>E</kbd></span><span>Effects menu: ray tracing, weather, looks, speed, sound</span>
            <span><kbd>I</kbd></span><span>Share, send or add a track (in the track menu)</span>
            <span><kbd>R</kbd></span><span>Restart the race, or a random track (in the track or main menu)</span>
            <span><kbd>Q</kbd> (hold)</span><span>Rewind the race</span>
            <span><kbd>P</kbd></span><span>Pause, any key to go on</span>
            <span><kbd>M</kbd></span><span>Steer with the mouse, and back to the keys</span>
            <span><kbd>Esc</kbd></span><span>Race menu: replays, restart, quit</span>
            <span><kbd>Backspace</kbd></span><span>From the replay back to driving</span>
            <span><kbd>F</kbd></span><span>Fullscreen</span>
            <span><kbd>F10</kbd></span><span>Screenshot (PNG at your display's resolution)</span>
            <span><kbd>F7</kbd> <kbd>F8</kbd> <kbd>F9</kbd></span><span>Volume down, up, sound off and on (not in the track editor)</span>
            <span><kbd>^</kbd> / <kbd>&#96;</kbd></span><span>How it runs: frames a second, slowest frame (the key left of 1)</span>
          </div>
          <p style="margin-top:.7rem">Keys are named as on a US keyboard, by their place: on a French one gear up is the key marked Q, gear down W and rewind A; on a German one gear down is Y.</p>
          <p>Touch: buttons over the race, once the screen is touched. On a phone, <a href="?perf">add ?perf to the address</a> to see how it runs.</p>
          </div><div id="su-pads"></div>
        </div></span>
      <span class="info"><button class="lnk" aria-expanded="false">${SIGN.opp}Known issues</button>
        <div class="pop">
          <h2>Known issues</h2>
          <ul>
            <li class="su-vers"><b>Only Stunts 1.1</b> runs: other versions are turned away for now.</li>
          </ul>
        </div></span>
      <span class="info"><button class="lnk" aria-expanded="false">${SIGN.log}Changelog</button>
        <div class="pop">
          <h2>Changelog</h2>
          <p><b>v1.6.0</b> &middot; Dec 31 2026</p>
          <ul>
            <li>It runs on the Steam Deck, in Game Mode too, with the Deck's own buttons. Take the app's Linux tar.gz and add its Stunts-HD.sh to Steam.</li>
            <li>Light by the time of day. Midday, sunset, dusk or night, under Ray tracing in the Effects menu (E), seen at once. Long shadows and a pink sky at sunset; stars, lit windows and headlights at night. It is worked out by formula, made after ray traced pictures, so no special graphics chip is needed. Off, the plain HD look, is what you start with.</li>
            <li>Weather. Cloudy, rain, fog, snow or storm, at any hour, chosen beside it. Wet roads that shine, drops and flakes that fall, lightning in a storm. It is for looks only. The car drives the same.</li>
            <li>Roads catch a little of the sky and of what stands on them, wet ones the most, when an hour or a weather is chosen. Road reflections and Water reflections are two switches.</li>
            <li>Each race its own. With Each race in the Effects menu every race can have another hour and other weather, or a day passes, from midday to night, an hour on with each. The track screen shows the light of the hour and the weather too, rain, snow and lightning included, with fine, clean shadows when you zoom in.</li>
            <li>A new sound card. The game's own notes, engines and crashes, played by fuller instruments made in code, nothing to download. The AdLib's sound of 1990 is one choice away in the Effects menu, at once.</li>
            <li>Roland MT-32 music, a first version (thanks, vrbandwagon!). Drop your own two MT-32 ROM files (MT32_CONTROL.ROM, MT32_PCM.ROM) on the game once and reload. MT-32 music is then a switch on the Effects menu's Sound page, and plays after one more reload. The ROMs stay in your browser. The game's own MT-32 driver plays, through the Munt emulator.</li>
            <li>The Effects menu (E, or the right stick pressed in) made anew, in the style of the game's replay panel, with pages, real switches, little pictures to choose by, and a line on what each does, and for most switches what it costs. It stands beside the race, so nearly every change shows at once, and fits a phone. A small sign shows while ray tracing loads. Grass is gone from it.</li>
            <li>The race display made anew. Small instruments in the corners for the clock, the speed, the revs and the gear, easy to read over anything. Its keys can be clicked, and on a phone each is a button. A few seconds into a race the list of keys dims, and lights up again when the mouse moves.</li>
            <li>Detailed models. More to see on the track's buildings and pieces (offices, barns, gas stations, bridges, loops and more), in the game's own flat colours. Detailed models in the Effects menu switches them off, for the game's plain ones.</li>
            <li>Roads have a pale painted line along each edge, as real ones do, on ramps, bridges and banked corners too. It goes with Detailed models.</li>
            <li>Clouds with depth in races. Solid ones at places of their own, near ones sliding past far ones as you drive (Clouds with depth in the Effects menu, off for the game's flat ones in every weather).</li>
            <li>Dust and tyre smoke, and moving water, are new in the Effects menu, on from the start.</li>
            <li>The fence round the map is wire netting you can see through, with its posts, lit by the hour like all the rest; it was a dark band.</li>
            <li>Faster, with the same picture (thanks for the reports, dukenukem-king!). The 3D view's colours are worked out once a face instead of again for every pixel, shadows and sky only where they show, and nothing empty is sent to the graphics chip. Tracks full of buildings, bridges and loops gain the most. And the game rests between its frames. It kept a processor core fully busy through every race.</li>
            <li>Fast screens (120 Hz and up). Every refresh is drawn where the computer keeps up, for smoother motion; it was every other one. Full refresh rate in the Effects menu switches it off, to save power.</li>
            <li>Large and Retina screens get a sharper picture where the graphics chip has room for it.</li>
            <li>Slower graphics chips. The 3D view's resolution settles where it can be held, instead of stepping up and down every few seconds, a hitch each time; and it is lowered on fast screens too, where that never worked.</li>
            <li>Slow computers. When pictures still come late at the lowest resolution, effects switch off by themselves (reflections first, then shadows). The Effects menu shows it, takes it back, and has a switch for it (Lower when slow).</li>
            <li>A loading screen before the game shows. What the 3D view needs is made then, all at once, and the title and the menus run smoothly from the start; they stood still again and again for it on a first visit. The first race starts with less of a wait too.</li>
            <li>The chase camera holds steady. The car no longer slides from side to side at each touch of the wheel, and in a loop the camera swings smoothly round with it. After a crash against a ramp it no longer stands inside the ramp.</li>
            <li>Cars stand on the road. They hung a little over it, more after each landing, and their shadows began short of the tyres.</li>
            <li>Other versions of the game run too (thanks, brummilab!). Stunts 1.0 (October 1990) and 4D Sports Driving, the European release (December 1990 and February 1991). A first version, so tell me what goes wrong. Open the zip (in the app, or the folder) as you would Stunts 1.1's. Each plays as its original did, quirks included.</li>
            <li>From the replay straight back to driving (thanks, vrbandwagon and foops!). Backspace, or B on a gamepad, goes on from where you stopped. If you wound the replay back, the game asks first.</li>
            <li>Touch: a tap on Restart says that it wants to be held for a moment. It did nothing before, and looked broken.</li>
            <li>M turns on steering with the mouse, as in the original, and M again now goes back to the keys. A message says which. The lists of keys have M, and P for a pause.</li>
            <li>3D for glasses, a first version. Press V in a race for red and cyan, again for side by side (3D televisions and headsets), again for off.</li>
            <li>Gamepads and the Steam Deck. The signs in the game are those of what you play with, the keyboard's letters or your own pad's buttons (Xbox, PlayStation, Nintendo, Steam Deck), and Controls, new under Options, lists what each one does. In the track editor a line of them stands below the pieces.</li>
            <li>Import / Export made anew. A map shows the track before you add it, and it works with a finger, the keys or a gamepad (I or Y in the track menu). A track file the game could not drive on is refused.</li>
            <li>Wide windows, dashboard on. The cockpit goes on to the sides in the game's own dots. A dial or a vent that the picture's edge cuts is finished, the dash ends, and where there is room a door follows (the Indy car keeps its open nose). The sides were stretched, bent bands of a few colours.</li>
            <li>Wide windows. The main menu and the title fill the screen, however wide it is. The menu's landscape goes on inside its striped frame, and the title's red car, cut off at the picture's edge since 1990, is all there. What is added was drawn dot by dot in the same style and colours. Stunts 1.1's title also has a small HD under the name. H still shows the originals.</li>
            <li>Wide windows. The car showroom is as wide as the window, its curtains whole at last. The 1990 picture cut them through the middle. The page where you choose an opponent lies on a whole desk, down to the last row. The folder has its edges, the key fob its other half. The score screens and the Options screen reach out to the sides too, where they had black bars.</li>
            <li>The car showroom. The shadow lies on the turntable, under the tyres (it cut through the wheels), and a car shown for the first time no longer flashes.</li>
            <li>The Options screen has Effects and Wheel (and Files on a phone) in a second box like the game's own, in place of buttons at the side.</li>
            <li>Wide windows. The opening's drive over the big logo fills the screen too, its stars with it, out to where the 1990 game never showed them. The logo's road no longer flickers where its pieces meet.</li>
            <li>The track editor. Its title is now two tabs, Track and Terrain, right above the pieces. Water, hills and slopes were behind a secret key, or a button off to the side.</li>
            <li>Wide windows. The mouse arrow goes everywhere, over the sides, the corners and the menus. It stopped at the edge of the old 4:3 picture, and cut black bars into a paused race there. A track can be turned and zoomed from the sides too.</li>
            <li>The wheel's settings, your files (F6, or Files on a phone's Options screen), the messages and the performance box made anew in the same style, and large enough for a finger. A wheel's setup can be stopped with a tap.</li>
            <li>The performance box (the key left of 1) counts pictures, not the screen's refreshes; Shift and that key save a log of the last minute or so, to send with a report; Alt and that key, in a race, measure what each setting costs.</li>
            <li>Effects chosen on the track screen. Detailed models shows there at once, and what you only see in a race says so.</li>
            <li>Paused means paused. Dust, smoke, fire, rain, water and clouds stand still with the race, and go on from there. Leaving the window pauses a race once; it could set it going again.</li>
            <li>Cleaner picture. Windows, signs and road lines far off no longer flicker through what they lie on, a wall or a road's end that was missing from some angles is back, and the last faint dashed seams down the joints of long elevated-road walls are gone.</li>
            <li>Tyre marks on the grass start at the wheels again. They were hidden near the car, and at speed on a slow computer they stopped behind it.</li>
            <li>The ghost car. A race you rewound or continued is no longer kept as your best, nor one at the slow simulation speed. A race rewound all the way to the start line counts as a new one, high scores and ghost included.</li>
            <li>R starts the race again in the middle of a crash too; it led to the results.</li>
            <li>H on a paused race or a stopped replay keeps the PAUSE box and the replay's buttons on the screen.</li>
            <li>The track menu. Esc out of More Tracks left a black screen. A list of more than 127 tracks always has your own in it. Several files dropped at once all come in, also when their long names begin alike, and tracks with long names in your zip or folder are there. A track whose scenery your copy hasn't got, or a broken replay, is refused; it stopped the game.</li>
            <li>In a round tunnel the camera of a low car, as the Indy car, stays inside, up the walls and on the roof too. The land no longer cuts through.</li>
            <li>Driving up a ramp, the road beyond it no longer vanishes from under you.</li>
            <li>Driving down a ramp, the chase camera stays above the road.</li>
            <li>Dropping in a track you already have no longer wipes its best times.</li>
            <li>Pressing R just after the finish no longer saves your high score without a name.</li>
            <li><b>Random track</b> in the track menu, or <kbd>R</kbd> there and in the main menu (thanks for the idea, vrbandwagon!). Six styles, four sizes, how hard, and how much of what. The track shows in 3D as you choose. Every track gets a name, which you can change. Save puts it on your list, and Send copies a link that opens the very same track for a friend.</li>
            <li>A track with a short name such as EVIL shows its name in the track menu. Four letters of some widths were taken for the race clock.</li>
            <li>Import / Export is called <b>Share</b> now. Send a track or add one, and it keeps its name on the way. A bin beside it deletes a track of your own.</li>
            <li>The lakes on the small map there have their shores the right way round.</li>
            <li>MT-32 music works in 4D Sports Driving of February 1991 too. The game stopped with an error there (thanks, vrbandwagon!).</li>
            <li>The desktop app finds your two MT-32 ROM files in the Stunts folder, or in the zip with the game.</li>
            <li>If the MT-32 can't play, the game goes on and tells you.</li>
            <li><kbd>E</kbd> in the look of 1990 tells you to press <kbd>H</kbd> for HD mode first. It did nothing.</li>
            <li>Watching the opponent from inside their car shows the road again, not the car's own body.</li>
            <li>A track that can't be raced says why. Leaving the editor with one asks first, Keep Editing or Exit Editor, and Let's Drive, which only opened the editor without a word, tells the reason with it. Check track, below the editor's pieces (C, or Menu on a gamepad), tells you at any time.</li>
            <li>The track editor. F1 to F10 are its ten pages of pieces again (F6 to F10 were the page's own), a held arrow key goes on over the map, a click on Load held a moment too long no longer picks the first track, Esc in Save leaves the track's name as it was, and on a phone Save and Load have a Cancel button.</li>
            <li>Driving with the mouse, chosen in the game's Options, works.</li>
            <li>Every menu works with the arrow keys alone, and so with a gamepad, up from the track menu's buttons to Random and Share, down past Done in the Options to Effects, Wheel and Controls, up from the track editor's pieces to its tabs. Your files and this welcome page too.</li>
            <li>The replay of a crash shows the wreck where it lay. The HD look could throw it to another place than in the race.</li>
            <li>R starts the race again on a slow or busy computer too. A key pressed as the picture stood still was lost, or left you in the replay panel.</li>
            <li>The dashboard (D) stays as you set it when a race is started again; R turned it off, for the next races too.</li>
            <li>Cars close up. The Porsche 962 had a grey band across its nose, the Countach and the Ferrari GTO broken headlights, and the LM-002 a hard line through its windows.</li>
            <li>One whole screen follows the next, with no more scattered dots of two at once, and a race begins with the cars on the line. The square tunnel has light inside at night.</li>
            <li>Gamepads rumble, hard in a crash, a thump as you land, lightly on grass and kerbs. In Chrome, Edge, Safari and the app; Rumble in the Effects menu, on its Action page, switches it off.</li>
            <li>Gamepad. The gas still held on A as a race ends no longer skips the results, or saves your time without a name.</li>
            <li>Gamepad. Names can be typed with it. A small keyboard comes up on the screen for a high score and where you save a track or a replay, and Y puts it away and back.</li>
            <li>Gamepad. B leads back on every screen (on the car's and the opponent's it pressed the button that was lit), any button ends a pause and does nothing else, and after a tap on the screen the finger's buttons go as soon as you drive on with the pad.</li>
            <li>A replay of a car your copy doesn't have is not taken in, and says so. The 1990 game stopped for good at Please Check Disk.</li>
            <li>The browser's own keys work. F5 and Ctrl+R load the page again, Ctrl and + or - make it larger or smaller.</li>
            <li>A browser without 3D graphics shows the game in its 1990 look, and says why; it was a black page.</li>
            <li>The desktop app finds your copy by itself in a Stunts folder beside it. On Windows and Linux it looks in your home folder and in Documents too, and it is portable. All it keeps lies beside it. What you have already comes along.</li>
            <li>The original look. The drive out of the truck at the start is seen from the driver's seat, as in 1990, and the truck stays where it is, in every camera but the chase one (thanks, sebastian926!).</li>
            <li>The game starts even when the browser's storage is blocked or one of your saved files can't be read.</li>
          </ul>
          <details><summary>v1.5.24 &middot; Dec 11 2026</summary><ul>
            <li>Walls: no more thin dark vertical seams where one track piece meets the next (thanks, dukenukem-king!).</li>
            <li>Walls: a likely fix for short green dashes at the horizon's height on some graphics chips.</li>
            <li>Smoother: less work each frame for the shadows, the sky, the on-screen display and the road's rays, and no more slow build-up of graphics memory during a race.</li>
            <li>Faster on most graphics chips: hidden surfaces are skipped before they are shaded, and each shadow map is read once a pixel, not four times. Edges come out a shade cleaner.</li>
            <li>Lighter on the graphics chip: the shadow maps are kept while nothing moves (waiting at the start, paused, a menu), and faces turned from the sun no longer look shadows up.</li>
          </ul></details>
          <details><summary>v1.5.23 &middot; Dec 7 2026</summary><ul>
            <li>Effects menu (E, or the Effects button on the Options screen): shadows, water reflections, HD explosions, car crumpling, grass, full resolution and antialiasing, each on or off and remembered (thanks, issue 41!).</li>
            <li>Logitech wheels with force feedback, over WebHID (thanks, PR 42!).</li>
            <li>Engine sound: its tone no longer stays changed after the revs drop and rise again (thanks, CommonLoon102!).</li>
            <li>Cockpit view: no more teal patch on the grass near the camera.</li>
            <li>Wide screens: no black bars beside the Calculating Opponent Time box after a crash (thanks, dukenukem-king!).</li>
            <li>Lighter on the graphics chip and processor: simpler shadow lookups, the horizon matched with far less work.</li>
          </ul></details>
          <details><summary>v1.5.22 &middot; Oct 26 2026</summary><ul>
            <li>Phones and tablets: a Keyboard button where the game asks for a name (a high score, saving or loading a replay or track); tapped, it empties the name for typing afresh, and on Android the page makes room above the keyboard (thanks, brummilab!).</li>
            <li>Car select: the Lamborghini LM-002's roof no longer cut off on the turntable.</li>
            <li>Rewind (Q): the engine is heard again afterwards.</li>
          </ul></details>
          <details><summary>v1.5.21 &middot; Oct 23 2026</summary><ul>
            <li>Smooth and sharp: full resolution and antialiasing again, lowered only while the graphics chip can't keep up (and raised again when it can), sharper shadows, water reflections back.</li>
            <li>Much lighter on laptops: the game no longer keeps a processor core busy while it waits, the track is drawn in blocks so the shadows draw only what's near them, and the picture is handed to the browser only when it changed.</li>
            <li>Steadier motion: a game frame arriving a little late no longer makes the picture stop and jump.</li>
            <li>Cleaner picture: no streaks on sunlit walls, no dark line along the top of walls under a roof, and the opponent's colour no longer flashes on your car.</li>
            <li>Races sound as in the original (as DOSBox plays them): landings and crashes no longer pitched up and boosted, and no landing thump when the menu music starts after a race.</li>
          </ul></details>
          <details><summary>v1.5.20 &middot; Oct 22 2026</summary><ul>
            <li>Runs far lighter: smooth on laptops on battery and older graphics chips. The 3D view draws at about a million pixels (scaled up), shadows from smaller maps, a 120 Hz screen draws every other picture, and ambient occlusion is off (?full brings everything back).</li>
          </ul></details>
          <details><summary>v1.5.19 &middot; Oct 22 2026</summary><ul>
            <li>Phones: the sound now starts on Android.</li>
            <li>The opponent's words on the results screen are black again, even when you race straight away with the opponent remembered from your last visit (Skid's were teal).</li>
            <li>The version shows on every menu, in OG mode too.</li>
          </ul></details>
          <details><summary>v1.5.18 &middot; Oct 22 2026</summary><ul>
            <li>Smoother with the TV camera: no more stutter while it pans to follow the car.</li>
            <li>Phones that report a fine pointer without a mouse (such as the Galaxy S26) now get the lighter phone settings (thanks, brummilab!).</li>
            <li>Gamepads: the d-pad works in DirectInput mode too (8BitDo's D mode), so pads without a stick can steer.</li>
            <li>OG mode remembers your car, opponent and track at the start of a race again.</li>
          </ul></details>
          <details><summary>v1.5.17 &middot; Oct 22 2026</summary><ul>
            <li>Gamepads work as the game's own joystick: pick Joystick in Options, then swing the stick around to calibrate.</li>
            <li>OG mode starts a race as the original did, with the car driving out of the truck.</li>
            <li>The dashboard turned on in the Replay Menu stays on after Continue Driving, in OG mode too.</li>
            <li>Touch: Race on the results screen starts the race again instead of the replay; Restart the race? is asked only when picked by touch.</li>
            <li>Smoother and lighter on fast screens (120 Hz and up), and sharper on large ones.</li>
            <li>The menus show the version, small, bottom left.</li>
          </ul></details>
          <details><summary>v1.5.16 &middot; Oct 21 2026</summary><ul>
            <li>Phones run smoother, and OG mode's ghost car no longer slows them down.</li>
            <li>Re-Start Driving in the Replay Menu asks first, so a race isn't thrown away by mistake. Touch: a T button for the opponent's view, and restart needs a short hold.</li>
            <li>Phones and tablets: Start goes fullscreen where the browser allows it; on an iPhone, Add to Home Screen opens the game without the address bar.</li>
            <li>The track menu's preview no longer breaks after switching tracks, and more custom tracks can be added.</li>
            <li>?perf shows the performance box, at the top in the middle.</li>
          </ul></details>
          <details><summary>v1.5.15 &middot; Oct 18 2026</summary><ul>
            <li>Phones and tablets: touch buttons over the race to steer, drive, change gear, rewind, restart and more, in the game's own button style (thanks, brummilab!).</li>
            <li>Phones: the page no longer zooms by accident, the game runs lighter, and the zip of your game can be picked (thanks, brummilab!).</li>
          </ul></details>
          <details><summary>v1.5.14 &middot; Oct 18 2026</summary><ul>
            <li>Rewind: hold Q to take the race back a second at a time. A rewound race counts as "continued", as in the original: its time goes in no high score table.</li>
            <li>F10 saves a screenshot at your display's resolution; the key left of 1 shows how smoothly it runs (thanks, brummilab!).</li>
            <li>On a phone, the hills no longer cover the Play button; other versions of the game are named when picked (thanks, brummilab!).</li>
          </ul></details>
          <details><summary>v1.5.13 &middot; Oct 18 2026</summary><ul>
            <li>Track editor: the mouse pointer keeps up with the mouse, instead of trailing it in small steps (thanks, brummilab!).</li>
          </ul></details>
          <details><summary>v1.5.12 &middot; Oct 17 2026</summary><ul>
            <li>Replays: the mouse works while the replay plays, so its buttons no longer need a pause first (thanks, brummilab!).</li>
            <li>Desktop app: F and Alt+Enter switch the window in and out of fullscreen (thanks, brummilab!).</li>
          </ul></details>
          <details><summary>v1.5.11 &middot; Oct 17 2026</summary><ul>
            <li>The mouse pointer no longer flickers in the menus and the track editor (thanks, brummilab!).</li>
          </ul></details>
          <details><summary>v1.5.10 &middot; Oct 15 2026</summary><ul>
            <li>Checked against all 6,907 replays in Chocolate Stunts' test pack: every one plays back exactly as in DOS.</li>
            <li>OG mode: the in-car dashboard's edge is drawn exactly as the original draws it, without a stray line of pixels.</li>
          </ul></details>
          <details><summary>v1.5.9 &middot; Oct 15 2026</summary><ul>
            <li>Replays recorded in DOS play back as recorded again: one stopped with "divide by zero", and the bump-bug fix sent others off course, so it's off for now.</li>
          </ul></details>
          <details><summary>v1.5.8 &middot; Oct 14 2026</summary><ul>
            <li>Widescreen in-car view: the dashboard wraps round the sides on a smooth, gentle curve, without its gauges copied out, and goes with the picture when you leave a race.</li>
            <li>Dashboard on or off (<kbd>D</kbd>) is remembered from race to race.</li>
            <li>Drowning fills the whole screen again, and no more seeing through the Acura's side intake.</li>
          </ul></details>
          <details><summary>v1.5.6 &middot; Oct 13 2026</summary><ul>
            <li>OG mode: the picture's black side bars are back where they belong.</li>
          </ul></details>
          <details><summary>v1.5.5 &middot; Oct 13 2026</summary><ul>
            <li>In-car view: no tyre marks in front of the camera, and drowning fills the whole screen.</li>
          </ul></details>
          <details><summary>v1.5.4 &middot; Oct 13 2026</summary><ul>
            <li>Clouds no longer multiply after restarts and camera changes, or drift in the in-car view.</li>
            <li>In-car view: banked corners and the road under the car no longer drop out of view.</li>
          </ul></details>
          <details><summary>v1.5.3 &middot; Oct 12 2026</summary><ul>
            <li>Racing the same track again after picking another car no longer shows a black scene with giant polygons.</li>
            <li>Car windows flush with the body, with nothing of the car's inside showing round them.</li>
            <li>Add-on cars (ZakStunts pack): grilles and rear panels as the original drew them.</li>
            <li>Tyre marks one even shade.</li>
          </ul></details>
          <details><summary>v1.5.2 &middot; Oct 11 2026</summary><ul>
            <li>More Tracks no longer crashes with a big track pack (over 127 tracks), and long track names from packs open.</li>
            <li>Tyre marks only from the wheels on the grass, and no longer showing through things.</li>
            <li>Paused or in a replay, the 3D view fills the screen round the panel.</li>
            <li>Car windows look like glass, sized to their frames; no flash of the settings line leaving a race; no stutter the first time things appear.</li>
          </ul></details>
          <details><summary>v1.5.1 &middot; Oct 11 2026</summary><ul>
            <li>Desktop app: pick your game as a folder or a zip (on Windows and Linux the one dialog only showed folders).</li>
            <li>A tick once your game is in; fullscreen and skip-this-screen on to start with.</li>
            <li>A Quit button, and quitting the game to DOS closes the app (it started the game again).</li>
          </ul></details>
          <details><summary>v1.5 &middot; Oct 11 2026</summary><ul>
            <li>Download for desktop: a button beside Play in your browser, for macOS, Windows and Linux.</li>
            <li>The desktop app has its own simple front page: open your Stunts folder, then play. It can go fullscreen and skip that page next time.</li>
          </ul></details>
          <details><summary>v1.4.1 &middot; Oct 11 2026</summary><ul>
            <li>Desktop app: one Mac download that runs at full speed on Apple Silicon and Intel (the Intel-only one crawled on Apple Silicon Macs).</li>
            <li>The app has its own icon on every system.</li>
          </ul></details>
          <details><summary>v1.4 &middot; Oct 11 2026</summary><ul>
            <li>A desktop app for macOS, Windows and Linux, on GitHub: open your Stunts folder or zip and play, no browser needed.</li>
          </ul></details>
          <details><summary>v1.3 &middot; Oct 11 2026</summary><ul>
            <li>Big add-on cars (like the DAF Siluro) no longer stop the game when the race loads: it now has as much memory as in DOSBox.</li>
            <li>If the game ever does stop, the welcome page says why.</li>
          </ul></details>
          <details><summary>v1.2 &middot; Oct 11 2026</summary><ul>
            <li>Pressing a key during the intro no longer freezes the game on a black screen.</li>
            <li>Extra cars in your copy work: no more endless "Please check disk" when you pick one.</li>
          </ul></details>
          <details><summary>v1.1 &middot; Oct 10 2026</summary><ul>
            <li>Hills are shaded by the sun, roads up them too, and the cracks between hill pieces are gone.</li>
            <li>No more sky showing through gaps under roofs (the barn and friends).</li>
            <li>Widescreen goes as wide as your screen, even 32:9.</li>
            <li>Smoother shadows: loops, bridges and ramps, and trees on traffic islands now cast them.</li>
            <li>The flickery dissolve between menu screens is gone in HD mode.</li>
            <li>An update going live no longer breaks a game you're starting.</li>
            <li>The source is on GitHub.</li>
          </ul></details>
          <details><summary>v1.0 &middot; Oct 9 2026</summary><ul>
            <li>First release.</li>
          </ul></details>
        </div></span>
      <span class="info"><a class="lnk" href="https://github.com/mr-finster/stunts-hd" target="_blank" rel="noopener">${SIGN.src}GitHub</a></span>
      <span class="info"><a class="lnk" id="su-support" href="https://buymeacoffee.com/mrfinster" target="_blank" rel="noopener">${SIGN.sup}Support me</a></span>
    </nav>

    <p class="note">A fan-made recompilation of Stunts (Distinctive Software, 1990): the game's own code is translated ${root.stuntsHost ? 'on your computer' : 'in your browser'} from the copy you bring, and the PC around it is rebuilt. No game files are included: you need your own copy. Stunts © 1990 Distinctive Software / Broderbund. Not affiliated with or endorsed by them. Made with the help of AI coding tools.</p>
  </main>
`;

  function show(onReady, note, check, ready, kept) {   // (kept: there is a copy, only its map could not be fetched: no other is looked for)
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const el = document.createElement('div'); el.id = 'setup'; el.innerHTML = HTML; document.body.appendChild(el);
    if (window.StuntsControls) el.querySelector('#su-pads').innerHTML = '<h2>Gamepad</h2><p>The buttons as an Xbox pad names them. The game shows the signs of your own: Xbox, PlayStation, Nintendo or Steam Deck. This list is in the game too: Options, then Controls.</p>' + StuntsControls.table() + '<p style="margin-top:.7rem">The left stick steers, by how far you push it, and moves in the menus as the d-pad does. On other pads Menu is called Start, and View is Back or Select.</p>';   // (made from the very table the pad is read by: controls.js)
    // (issue 10: the other versions this site has a map for, boot.js: named where the page says which copies run)
    if (root.StuntsBoot && StuntsBoot.others) StuntsBoot.others().then(names => {
      if (!names.length) return;
      const v = el.querySelectorAll('.su-vers'), list = names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0];
      if (v[0]) v[0].textContent = `${list} run${names.length === 1 ? 's' : ''} too, newly: tell me what goes wrong. Other versions don't run yet.`;
      if (v[1]) v[1].innerHTML = `<b>Stunts 1.1</b> and, newly, ${list} run: other versions are turned away for now.`;
    }).catch(() => {});
    const status = el.querySelector('#su-status'), input = el.querySelector('#su-file'), tv = el.querySelector('#su-tv');
    tv.onerror = () => tv.remove();   // (no trailer next to the page: the title shows)
    // the trailer fetched whole and played from memory: the host answers no byte ranges, and without them the
    // player can't skip back or forward
    let tvUrl = '';
    if (!root.stuntsHost) fetch('media/trailer.mp4').then(r => r.ok ? r.blob() : Promise.reject())
      .then(b => { if (!tv.isConnected) return; tv.src = tvUrl = URL.createObjectURL(b); tv.play().catch(() => {}); }).catch(() => tv.remove());
    const say = h => { status.innerHTML = h; try { status.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_) {} };   // (the answer in view: on a short window it fell below the fold)
    if (note) say(note);
    // the game stopped itself last time (see worker.js): why, instead of just the welcome page again
    { let why = null; try { why = sessionStorage.getItem('stunts-stopped'); sessionStorage.removeItem('stunts-stopped'); } catch (_) {}
      // (issue 10: a file the game asked for and the copy does not have is said as that, not as a car or track too big.
      // The Stunts 1.0 download has no ALPINE.PVS, and its own SKIDS track, or Alpine picked as a track's horizon, asks
      // for it: the original stops there with "alpine FILE ERROR" too)
      const lost = why && /^(\S+?)\.\w+ FILE ERROR$/i.exec(why), esc = t => t.replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c]);
      if (lost) say(`<span class="bad">The game stopped: it asked for a file your copy doesn't have, <code>${esc(lost[1].toUpperCase())}</code> (as the original does: "${esc(why)}").</span> The track or car that needs it can't be used with this copy.`);
      else if (why) say(`<span class="bad">The game stopped: ${esc(why)}.</span> An add-on car or track in your copy may be too big for it: try another.`); }
    let latest = 0;
    // a good set in (from a zip just now, or kept from last time): the big button starts the game; the welcome screen
    // stays up till then (its links, Support me), and a small link loads a different copy
    const start = el.querySelector('#su-start'), up = el.querySelector('.cta label.btn'), again = el.querySelector('.cta .again');
    // (in the desktop app: the system's own dialog for your Stunts folder or zip, in place of the browser button)
    const open = el.querySelector('#su-open'), host = root.stuntsHost;
    let byHand = 0;   // (you are picking one: the app's own search keeps out of it)
    const pickBy = kind => async () => { if (byHand) return; byHand++; try { await pickOne(kind); } finally { byHand--; } };
    const pickOne = async kind => { let list; try { list = await host.pickGame(kind); } catch (_) { say('<span class="bad">That could not be read. Try another folder, or a zip.</span>'); return; } if (list) await take(list.map(f => new File([f.data], f.name))); };
    if (host) { open.hidden = false; up.hidden = true; open.onclick = pickBy('folder'); again.onclick = e => { e.preventDefault(); open.onclick(); }; }
    // the desktop app's own front page (see the CSS): your game in a line, its two options (kept in this app's storage:
    // index.html reads them at the next start), About with the links the page leaves out, and its own wording
    if (host) {
      el.classList.add('app');
      tv.pause(); tv.removeAttribute('src');
      const li = el.querySelectorAll('#su-steps li');
      // (step 1: a folder or a zip, a button each: Windows' and Linux's dialogs pick one kind or the other)
      const zip = open.cloneNode(true); zip.id = 'su-zip'; zip.classList.add('alt'); zip.onclick = pickBy('zip');
      zip.innerHTML = zip.innerHTML.replace(/<path[^>]*>/, '<path d="M5 2.5h7l3.5 3.5v11.5H5zM9 4.5h2M9 7h2M9 9.5h2M8.5 12h3v3h-3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>');
      li[0].querySelector('.pick').append(open, zip); li[1].appendChild(start); start.hidden = false;
      li[0].querySelector('small').textContent = navigator.platform.startsWith('Mac') ? "Your own copy of Stunts. It's read here, never uploaded." : "Put it in a folder called Stunts beside this app and it's found by itself, or pick it here. It's never uploaded.";
      start.lastChild.textContent = 'Play'; open.lastChild.textContent = 'Folder'; zip.lastChild.textContent = 'Zip';
      for (const i of el.querySelectorAll('.more .info')) if (/Keys/.test(i.firstElementChild.textContent)) i.classList.add('keep');
      for (const k of ['full', 'skip']) {
        const box = el.querySelector('#su-' + k);
        box.checked = true; try { box.checked = localStorage.getItem('stunts-app-' + k) !== '0'; } catch (_) {}   // (both on unless turned off)
        box.onchange = () => { try { localStorage.setItem('stunts-app-' + k, box.checked ? '1' : '0'); } catch (_) {} };
      }
      el.querySelector('#su-skip').parentElement.title = (/Mac/.test(navigator.platform) ? 'Cmd' : 'Ctrl') + '+Shift+H (the Welcome Screen item in the Game menu) brings this screen back';
      const ab = document.createElement('span'); ab.className = 'info keep';
      ab.innerHTML = `<button class="lnk" aria-expanded="false">${SIGN.log}About</button><div class="pop"><h2>About</h2>`
        + '<p><b>Stunts HD <span id="su-version"></span></b>: Stunts / 4D Sports Driving (1990), recompiled and redrawn in HD. Your own copy of the game is needed: none of it is included.</p>'
        + '<p>Open source (MIT): <a href="https://github.com/mr-finster/stunts-hd" target="_blank" rel="noopener">github.com/mr-finster/stunts-hd</a><br>Play in the browser: <a href="https://stunts-recomp.pages.dev/" target="_blank" rel="noopener">stunts-recomp.pages.dev</a><br>Like it? <a href="https://buymeacoffee.com/mrfinster" target="_blank" rel="noopener">Buy me a coffee</a></p>'
        + '<p>Built on the Restunts project\'s reverse engineering. three.js (MIT). Made with the help of AI coding tools.</p></div>';
      el.querySelector('nav.more').appendChild(ab);
      const qt = document.createElement('span'); qt.className = 'info keep'; qt.innerHTML = `<button class="lnk">${SIGN.quit}Quit</button>`;
      qt.firstChild.addEventListener('click', () => host.quit()); el.querySelector('nav.more').appendChild(qt);
      host.version().then(v => { const e = el.querySelector('#su-version'); if (e) e.textContent = v; }).catch(() => {});
    }
    // (your copy in a line: its tracks, and the cars it adds to the game's eleven)
    const STOCK = new Set(['ANSX', 'AUDI', 'COUN', 'FGTO', 'JAGU', 'LANC', 'LM02', 'P962', 'PC04', 'PMIN', 'VETT']);
    const mine = files => {
      const n = Object.keys(files), tracks = n.filter(k => k.endsWith('.TRK')).length, cars = n.filter(k => /^CAR(.{4})\.RES$/.test(k) && !STOCK.has(k.slice(3, 7))).length;
      return `Your game: ${(files['MCGA.COD'] && OTHER[files['MCGA.COD'].length]) || 'Stunts 1.1'} &middot; ${tracks} track${tracks === 1 ? '' : 's'}${cars ? ` &middot; ${cars} add-on car${cars === 1 ? '' : 's'}` : ''}`;
    };
    const armed = files => {
      up.hidden = true; open.hidden = true; start.hidden = false; again.hidden = false;
      el.classList.add('armed'); el.querySelector('#su-mine').innerHTML = mine(files);
      if (host) { start.innerHTML = start.innerHTML.replace('Start game', 'Play'); open.hidden = false; again.hidden = true; const li = el.querySelectorAll('#su-steps li'); li[1].classList.remove('off'); li[0].classList.add('done'); li[0].querySelector('.n').textContent = '\u2713'; }
      start.onclick = ev => { if (host) { let f = true; try { f = localStorage.getItem('stunts-app-full') !== '0'; } catch (_) {} if (f) host.fullscreen(true); }
        // (a phone or tablet's browser, started by a touch: the game fullscreen from the start, where the browser allows it
        // (Android does; some Android phones also report a fine pointer, so the touch itself counts), an
        // iPhone does not, there Add to Home Screen opens it without the address bar, see index.html)
        else if ((ev && ev.pointerType === 'touch' || matchMedia('(pointer: coarse)').matches) && !matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
        if (closeWatch) closeWatch(); tv.pause(); if (tvUrl) URL.revokeObjectURL(tvUrl); el.remove(); st.remove(); onReady(files); };
    };
    if (ready) armed(ready);
    // (the desktop app looks for your copy itself, at the start and when you come back to its window from putting it there: each place in
    // turn till one holds a whole game. Never while you pick one yourself)
    if (host && host.findGame && !ready && !kept) {
      let busy = false; const tried = new Set();
      const find = async () => {
        let was = latest, first = ''; const off = () => byHand || was !== latest || !el.isConnected || el.classList.contains('armed');
        if (busy || off()) return; busy = true;
        try {
          for (const g of await host.findGame(true)) {
            if (tried.has(g.mark)) continue; if (off()) break; const l = await host.readFound(g.mark); if (off()) break; if (!l || !l.length) continue;
            const r = await take(l.map(q => new File([q.data], q.name)), g); if (r === true || r === 'newer') break; if (r === 'offline') break; tried.add(g.mark); was = latest; first = first || status.innerHTML;
          }
          if (first && !off()) say(first);
        } catch (err) { console.warn('looking for your copy: ' + err.message); } busy = false;
      };
      addEventListener('focus', function again() { if (el.isConnected) find(); else removeEventListener('focus', again); }); setTimeout(find, 0);
    }
    // (a hint at which copy it was, when the program is not the one this page knows: 4D Sports Driving, the game's
    // European release, has a different program; the size of MCGA.COD tells the versions apart)
    const which = files => {
      const cod = files['MCGA.COD'], size = cod ? cod.length : 0, n = collect.names || [];
      if (OTHER[size]) return `<br><small>This is <b>${OTHER[size]}</b>: it doesn't run here yet.</small>`;
      const eu = n.some(k => k.endsWith('.D4D') || /4D[ _-]?SPORTS/.test(k));
      // (the size only when it tells: the same size as 1.1's means a changed copy, and a GAME.EXE alone has none)
      const sz = size && size !== COD_11 ? `: its <code>MCGA.COD</code> is ${COD_11.toLocaleString('en')} bytes, yours is ${size.toLocaleString('en')}` : size ? ': this one looks like it but has been changed' : '';
      return `<br><small>${eu ? 'This looks like <b>4D Sports Driving</b>, the European release: its program is different and does not run here yet. ' : ''}`
        + `You need an original <b>Stunts 1.1</b>${sz}.</small>`;
    };
    async function take(list, found) { if (found) return takeIn(list, found); byHand++; try { return await takeIn(list); } finally { byHand--; } }
    async function takeIn(list, found) {   // (found: { path, mark }, when the desktop app found it itself. Answers true: it is in; 'newer': another pick came since; 'offline'; else false)
      const where = found ? 'In ' + found.path.replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c]) + ': ' : '';
      if (!list || !list.length) return false;
      const me = ++latest;
      say('Reading…');
      let files;
      try { files = await collect([...list]); } catch (err) { if (me === latest) say(where + `<span class="bad">${/^NotFound|^NotReadable/.test(err.name) ? 'A folder can\'t be opened here: zip it, and pick the zip.' : err.name === 'TypeError' || /Offset|bounds/.test(err.message) ? 'This zip could not be read (it may be a zip64 or damaged file): try making it again.' : err.message || err}</span>`); return false; }
      if (me !== latest) return 'newer';   // (a newer pick or drop since)
      const names = Object.keys(files), miss = missing(files);
      const tracks = names.filter(n => n.endsWith('.TRK')).length, replays = names.filter(n => n.endsWith('.RPL')).length;
      // (another release named first: Stunts 1.0 has other file names, and the list of what's missing told nothing)
      // (issue 10: unless this site has that version's map, boot.js: then it is built and runs as 1.1 does)
      if (files['MCGA.COD'] && OTHER[files['MCGA.COD'].length]) {
        let ok = false;
        // (issue 10: a copy of a version that does run here with a file missing is told which file, as a 1.1 copy is,
        // not that its version does not run: the program alone says whether this site has its map)
        if (check && (files['GAME.EXE'] || PROGRAM.every(n => files[n]))) { say('Building the game from your copy…'); let off = null; try { await check(files); ok = true; } catch (err) { if (err && err.offline) off = err; } if (me !== latest) return 'newer'; if (off) { say(`<span class="bad">${off.message}</span>`); return 'offline'; } }
        // (and one with a part of its program missing, which cannot be built to see: told what is missing when this
        // site has that version on offer, StuntsBoot.others)
        let offered = false;
        if (!ok && miss.length && root.StuntsBoot && root.StuntsBoot.others) { try { offered = (await root.StuntsBoot.others()).includes(OTHER[files['MCGA.COD'].length]); } catch (_) {} if (me !== latest) return 'newer'; }
        if (!ok && !offered) { say(where + `<span class="bad">This copy is another version of the game.</span>${which(files)}`); return false; }
      }
      if (miss.length) {
        say(where + `<span class="bad">That doesn't look like the whole game: missing ${miss.slice(0, 6).join(', ')}${miss.length > 6 ? ` and ${miss.length - 6} more` : ''}.</span> ${found ? 'Put all of it there, or pick another copy here.' : `Zip the full ${(files['MCGA.COD'] && OTHER[files['MCGA.COD'].length]) || 'Stunts 1.1'} folder and try again.`}</span>${collect.names && collect.names.some(k => k.endsWith('.D4D') || /4D[ _-]?SPORTS/.test(k)) ? which(files) : ''}`);
        return false;
      }
      if (check) {
        say('Building the game from your copy…');
        try { await check(files); } catch (err) { if (me === latest) say((err.offline ? '' : where) + `<span class="bad">${err.message || err}</span>${err.offline ? '' : which(files)}`); return err.offline ? 'offline' : false; }
        if (me !== latest) return 'newer';
      }
      let lost = ''; try { await store(files); } catch (_) { lost = ' <small>It could not be kept here (is the storage full?): you will need it again next time.</small>'; }
      if (host) { app('from', found ? 'found' : 'hand'); app('found', found ? found.mark : ''); if (!found) host.findGame(false).then(l => app('told', l.map(g => g.mark).join())).catch(() => {}); }
      if (host) { const t = el.querySelector('#su-steps li .t'); t.querySelector('b').textContent = found ? 'Found your Stunts' : 'Your Stunts is in'; t.querySelector('small').textContent = (found ? found.path + '. ' : '') + 'To use another copy, pick it here.'; t.querySelector('small').style.overflowWrap = 'anywhere'; }
      // (issue 10: a track whose scenery the copy has no picture for stops the game when it is picked, as in the original
      // ("alpine FILE ERROR"). The Stunts 1.0 download has no ALPINE.PVS, and its own SKIDS track asks for it: said here,
      // before it is met. A track's scenery is its byte 900: desert, tropical, alpine, city, country)
      const SCENERY = ['DESERT', 'TROPICAL', 'ALPINE', 'CITY', 'COUNTRY'], hasPic = n => ['PVS', 'VSH', 'XVS', 'PES', 'ESH'].some(x => files[n + '.' + x]);
      const noPic = names.filter(n => n.endsWith('.TRK') && files[n].length > 900 && SCENERY[files[n][900]] && !hasPic(SCENERY[files[n][900]]));
      const noPicNote = noPic.length ? ` <small>${noPic.slice(0, 4).map(n => n.slice(0, -4)).join(', ')}${noPic.length > 4 ? ' and others' : ''}: the scenery ${noPic.length === 1 ? 'it uses' : 'they use'} (${[...new Set(noPic.map(n => SCENERY[files[n][900]] + '.PVS'))].join(', ')}) is not in this copy, and the game stops when ${noPic.length === 1 ? 'it is' : 'one is'} picked.</small>` : '';
      say(`<span class="ok">✓ Found the game: ${names.length} files, ${tracks} track${tracks === 1 ? '' : 's'}${replays ? `, ${replays} replay${replays === 1 ? '' : 's'}` : ''}.</span>${noPicNote}${lost}`);
      armed(files); start.focus();
      if (host) say(noPicNote + lost);   // (the app says it in its own line: your game, under the button)
      return true;
    }
    input.onchange = async () => { await take(input.files); input.value = ''; };
    // a drop anywhere on the page (the TV says where)
    let depth = 0;
    el.addEventListener('dragenter', e => { e.preventDefault(); if (depth++ === 0) el.classList.add('over'); });
    el.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; el.classList.remove('over'); } });
    el.addEventListener('dragover', e => e.preventDefault());
    el.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); depth = 0; el.classList.remove('over'); take(e.dataTransfer.files); });
    // the links' panels: open on hover (where there is one) or a click, one at a time
    const infos = [...el.querySelectorAll('.info')];
    const shut = keep => infos.forEach(i => { if (i !== keep) { i.classList.remove('open'); i.firstElementChild.setAttribute('aria-expanded', 'false'); } });
    for (const i of infos) i.firstElementChild.onclick = e => {
      e.stopPropagation(); const o = !i.classList.contains('open'); shut(i);
      i.classList.toggle('open', o); i.firstElementChild.setAttribute('aria-expanded', String(o));
    };
    el.addEventListener('click', e => { if (!e.target.closest('.pop')) shut(); });
    el.addEventListener('keydown', e => { if (e.key === 'Escape') shut(); });
    // (Play in your browser is a label of the file box, which no key presses by itself)
    el.addEventListener('keydown', e => { if (e.target.tagName === 'LABEL' && /^(Enter| )$/.test(e.key)) { e.preventDefault(); if (!e.repeat) e.target.click(); } });
    // the arrows and a gamepad (a couch, a Steam Deck): from button to button by where they stand, Enter or A presses, Esc or B closes
    const spots = () => [...el.querySelectorAll('a[href], button, input[type=checkbox], label.btn, label.again')].filter(e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.pointerEvents !== 'none' && !e.disabled && r.bottom > 0; });
    const walk = (dx, dy) => {
      const pop = dy && [...el.querySelectorAll('.info.open .pop')].find(p => p.scrollHeight > p.clientHeight + 4); if (pop) { pop.scrollTop += dy * 80; return; }   // (a panel longer than its room: read on)
      const l = spots(), a = document.activeElement, mid = e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }; let to = null, best = 1e9;
      if (!l.includes(a)) to = l.includes(start) ? start : l.find(e => e.matches('.btn')) || l[0];
      else { const [x, y] = mid(a); for (const e of l) if (e !== a) { const [u, v] = mid(e), along = (u - x) * dx + (v - y) * dy, off = Math.abs((u - x) * dy) + Math.abs((v - y) * dx); if (along > 4 && along + off * 2.5 < best) { best = along + off * 2.5; to = e; } } }
      if (to) { if (to.tabIndex < 0 || to.tagName === 'LABEL') to.tabIndex = 0; to.focus({ focusVisible: true }); to.scrollIntoView({ block: 'nearest' }); }
    };
    if (host) addEventListener('keydown', function arrows(e) {   // (in a browser the arrows scroll the page, as anywhere)
      if (!el.isConnected) return removeEventListener('keydown', arrows); const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (d && !e.altKey && !e.ctrlKey && !e.metaKey && !/^(TEXTAREA|VIDEO)$/.test(e.target.tagName)) { e.preventDefault(); walk(...d); }
    });
    { let was = null; const look = () => {
      if (!el.isConnected) return; requestAnimationFrame(look); const g = navigator.getGamepads ? [...navigator.getGamepads()].find(g => g && g.connected) : null; if (!g) { was = null; return; }
      const b = i => !!(g.buttons[i] && g.buttons[i].pressed), x = g.axes[0] || 0, y = g.axes[1] || 0, now = { l: b(14) || x < -0.6, r: b(15) || x > 0.6, u: b(12) || y < -0.6, d: b(13) || y > 0.6, a: b(0) || b(9), b: b(1) }, hit = k => was && now[k] && !was[k];
      if (hit('l')) walk(-1, 0); if (hit('r')) walk(1, 0); if (hit('u')) walk(0, -1); if (hit('d')) walk(0, 1);
      if (hit('a')) { const a = document.activeElement; if (el.contains(a) && spots().includes(a)) a.click(); else walk(0, 1); } if (hit('b')) shut(); was = now;
    }; requestAnimationFrame(look); }
    // Watch: the trailer with sound, from YouTube, over the page, the TV paused meanwhile (a credentialless iframe, as Support
    // me's below; where there's none, the link itself opens YouTube in a tab of its own)
    let closeWatch = null;
    el.querySelector('#su-watch').addEventListener('click', e => {
      shut();   // (a link, not a panel: not left highlighted)
      if (!('credentialless' in HTMLIFrameElement.prototype)) return;
      e.preventDefault();
      if (document.getElementById('su-vid')) return;
      const back = document.createElement('div'); back.id = 'su-vid';
      back.innerHTML = '<div class="yt"></div><a class="ytlink" href="https://youtu.be/-K3rg_czeVo" target="_blank" rel="noopener">Watch on YouTube &#8599;</a><button class="x" aria-label="Close">&times;</button>';
      const f = document.createElement('iframe');
      f.credentialless = true;                                // (before its src)
      f.title = 'Stunts HD trailer'; f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true;
      f.src = 'https://www.youtube-nocookie.com/embed/-K3rg_czeVo?autoplay=1&rel=0&playsinline=1';
      back.firstChild.append(f);
      const playing = !tv.paused; tv.pause();
      const close = closeWatch = () => { closeWatch = null; back.remove(); removeEventListener('keydown', esc); if (playing && tv.isConnected) tv.play().catch(() => {}); };
      const esc = ev => { if (ev.key === 'Escape') close(); };
      back.addEventListener('click', ev => { if (ev.target === back || ev.target.closest('.x')) close(); });
      addEventListener('keydown', esc);
      document.body.append(back);
    });
    el.querySelector('#su-tvbtn').addEventListener('click', e => { e.stopPropagation(); el.querySelector('#su-watch').click(); });
    // Support me: Buy Me a Coffee's support panel, as on the VF1 page. This page is cross-origin isolated (the
    // game's memory is shared with its worker), so BMC's own widget can't embed its page here, but a credentialless iframe
    // can (Chrome, Edge). Where there's none (Safari, Firefox) the panel opens in a small window of its own.
    const BMC = 'https://www.buymeacoffee.com/widget/page/mrfinster?description=' + encodeURIComponent('Support me on Buy me a coffee!') +
      '&color=' + encodeURIComponent('#BD5FFF');
    // the changelog's older versions open and close with a quick slide (as on the VF1 page)
    el.querySelectorAll('.pop details').forEach(d => {
      const body = d.querySelector('ul');
      let anim = null;
      d.querySelector('summary').addEventListener('click', e => {
        e.preventDefault();
        const opening = !d.open || d.classList.contains('closing'), from = d.open ? body.getBoundingClientRect().height : 0;
        if (anim) anim.cancel();
        d.open = true; d.classList.toggle('closing', !opening);
        anim = body.animate({ height: [from + 'px', (opening ? body.scrollHeight : 0) + 'px'], opacity: [from ? 1 : 0, opening ? 1 : 0] }, { duration: 240, easing: 'cubic-bezier(.2,.7,.2,1)' });
        anim.onfinish = () => { anim = null; if (!opening) { d.open = false; d.classList.remove('closing'); } };
      });
    });
    const sup = el.querySelector('#su-support');
    sup.addEventListener('click', e => {
      e.preventDefault();
      if (!('credentialless' in HTMLIFrameElement.prototype)) {
        const w = 420, h = Math.min(760, screen.availHeight - 60);
        window.open(BMC, 'bmc', `popup,width=${w},height=${h},left=${(screen.availLeft || 0) + screen.availWidth - w - 24},top=${(screen.availTop || 0) + 24}`);
        return;
      }
      if (document.getElementById('su-bmc')) return;
      const wide = matchMedia('(min-width: 480px)').matches;   // BMC's widget: a panel at the right, or the whole phone screen
      const back = document.createElement('div');
      back.id = 'su-bmc';
      back.style.cssText = 'position:fixed;inset:0;z-index:2147483000;cursor:pointer';
      const f = document.createElement('iframe');
      f.credentialless = true;                                // before its src: without it the page is blocked here
      f.title = 'Buy Me a Coffee';
      f.allow = 'payment *';
      f.style.cssText = 'position:fixed;border:0;background:#fff;cursor:auto;' + (wide
        ? `right:18px;bottom:90px;width:420px;max-width:100vw;height:${innerHeight - 120}px;border-radius:10px;box-shadow:-6px 0 30px rgba(13,12,34,.1)`
        : 'inset:0;width:100%;height:100%');
      f.src = BMC;
      back.append(f);
      const close = () => { back.remove(); removeEventListener('keydown', esc); };
      const esc = ev => { if (ev.key === 'Escape') close(); };
      back.addEventListener('click', ev => { if (ev.target === back) close(); });
      if (!wide) {
        const x = document.createElement('button');
        x.setAttribute('aria-label', 'Close');
        x.innerHTML = '<svg width="16" height="16" viewBox="0 0 28 28"><path d="M2.45 27.65L.35 25.55 11.9 14 .35 2.45 2.45.35 14 11.9 25.55.35 27.65 2.45 16.1 14 27.65 25.55 25.55 27.65 14 16.1z" fill="#666"/></svg>';
        x.style.cssText = 'position:fixed;top:16px;right:16px;width:40px;height:40px;border:0;border-radius:100px;background:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer';
        x.onclick = close;
        back.append(x);
      }
      document.body.append(back);
      addEventListener('keydown', esc);
    });
  }
  // (the desktop app's own notes on the copy kept: from, 'hand' or 'found'; found, the mark of the one it found (desktop/places.js); told, one it told of)
  const app = (k, v) => { try { if (v != null) localStorage.setItem('stunts-app-copy-' + k, v); return localStorage.getItem('stunts-app-copy-' + k) || ''; } catch (_) { return ''; } };

  root.StuntsSetup = { app, load, store, forget, show, collect, loadRoms, storeRoms, complete: files => !missing(files).length,
    version: (/<b>v([\d.]+)<\/b>/.exec(HTML) || [])[1] || '' };   // (the newest in the changelog)
})(self);
