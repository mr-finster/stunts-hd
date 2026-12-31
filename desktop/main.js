// Stunts HD as a desktop app: the website's own build (dist/, from stunts/tools/site.py) served to a window under
// app://stunts/ with the headers the site sends (the game's memory is shared with its worker, which needs the page
// cross-origin isolated). Nothing of the game is in the app: the welcome screen asks for your copy, as on the site,
// and here can also open your Stunts folder (or zip) with the system's own dialog.
//   npm start                   run it (dist/ built first: python3 stunts/tools/site.py)
//   npm run selftest -- <dir>   open the game from <dir> without the dialog, start a race, save a screenshot, quit
//   npm run dist                the downloads for macOS, Windows and Linux into out/ (dist/ built first; map.json left out)
'use strict';
const { app, BrowserWindow, protocol, ipcMain, dialog, shell, Menu } = require('electron');
const path = require('path'), fs = require('fs'), places = require('./places.js');

const SITE = app.isPackaged ? path.join(process.resourcesPath, 'site') : path.join(__dirname, '..', 'dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.wasm': 'application/wasm', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json' };
const ISOLATED = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'same-origin' };

// Steam's Game Mode (gamescope, on the Steam Deck): the window never showed, only Steam's loading logo. What Electron apps
// there commonly need: X11 (gamescope's Xwayland). Not no-sandbox from in here: the helper that starts the pages is in its
// sandbox by then, and a page told that it has none cannot reach the shared memory: it crashed at once, and no window came.
// (The AppImage's own start script gives --no-sandbox where the system can't sandbox.)
const GAMESCOPE = process.platform === 'linux' && !!(process.env.GAMESCOPE_WAYLAND_DISPLAY || process.env.SteamDeck === '1' || process.env.SteamGameId);
if (GAMESCOPE) { app.commandLine.appendSwitch('disable-gpu-sandbox'); app.commandLine.appendSwitch('ozone-platform', 'x11'); }
// (Linux: a long frame mustn't get the GPU process killed, which froze gamescope; as an NW.js game does that runs there)
if (process.platform === 'linux') { app.commandLine.appendSwitch('disable-gpu-watchdog'); app.commandLine.appendSwitch('disable-gpu-process-crash-limit'); }

// portable: settings, saves and the app's copy of your game in "Stunts HD Data" beside the app, places.js (run from the source: the system's place)
let cannot = ''; const notes = [], BASE = app.isPackaged ? places.base({ platform: process.platform, execPath: process.execPath, appimage: process.env.APPIMAGE, appdir: process.env.APPDIR }) : null;
// (the system's place put together here: asking for 'userData' makes the folder there)
if (BASE && !app.commandLine.hasSwitch('user-data-dir')) {
  const standard = path.join(app.getPath('appData'), app.getName()), d = places.data({ base: BASE, platform: process.platform, standard, temp: app.getPath('temp'), log: (...a) => notes.push(a), warn: p => { cannot = p; } });
  if (d !== standard) { app.setPath('userData', d); app.setPath('sessionData', d); app.setPath('crashDumps', path.join(d, 'Crashpad')); }
}

// a log of the starts, kept beside the app's settings (log.txt, the last 300 lines): for a start that fails where it can't be
// watched (Steam's Game Mode), read later from elsewhere; added to, not started afresh, so a later start doesn't hide it
let logF = null;
const HOME = require('os').homedir(), bare = s => (HOME.length > 3 ? s.split(HOME).join('~').split(JSON.stringify(HOME).slice(1, -1)).join('~') : s);   // (no name of yours in it: your home folder is ~)
const log = (...a) => { try { if (!logF) { logF = path.join(app.getPath('userData'), 'log.txt'); fs.mkdirSync(path.dirname(logF), { recursive: true });
    let old = ''; try { old = fs.readFileSync(logF, 'utf8').split('\n').slice(-300).join('\n'); } catch (_) {} fs.writeFileSync(logF, old + (old && !old.endsWith('\n') ? '\n' : '') + '---\n'); }
  fs.appendFileSync(logF, new Date().toISOString() + ' ' + bare(a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ')) + '\n'); } catch (_) {} };
log('start', app.getVersion(), process.platform, process.arch, 'electron', process.versions.electron, { gamescope: GAMESCOPE, env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !/user/i.test(k) && /^(Steam|STEAM_COMPAT|GAMESCOPE|WAYLAND_DISPLAY|DISPLAY|XDG_SESSION|XDG_CURRENT|container|PRESSURE_VESSEL|APPIMAGE|SDL_VIDEO)/.test(k)).map(([k, v]) => [k, String(v).slice(0, 80)])) });
for (const n of notes) log(...n);
app.on('child-process-gone', (e, d) => log('child process gone', d));
process.on('uncaughtException', err => log('error', String(err && err.stack || err)));

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

const args = process.argv.slice(app.isPackaged ? 1 : 2);
const selftest = args.includes('--selftest') ? path.resolve(args[args.indexOf('--selftest') + 1] || '') : null;

// the game's files from a folder (any depth, as a zip of one would have them) or a zip, for the welcome screen to read
function readGame(p) {
  if (!fs.statSync(p).isDirectory()) { if (!places.fits(p, fs.statSync(p).size)) throw new Error('too large'); return [{ name: path.basename(p), data: fs.readFileSync(p) }]; }
  fs.readdirSync(p);   // (one that can't be read: said; one inside it: left out)
  const out = []; for (const f of places.files(p, log)) try { out.push({ name: path.basename(f.path), data: fs.readFileSync(f.path) }); } catch (err) { log('left out', f.path, String(err)); }
  return out;
}

// (a folder or a zip, as asked: on Windows and Linux one dialog can't pick either, it showed folders only)
let picking = false;
ipcMain.handle('pick-game', async (e, kind) => {
  if (selftest) return readGame(selftest);
  if (picking) return null; picking = true;   // (one at a time)
  try {
  const win = BrowserWindow.fromWebContents(e.sender), zip = kind === 'zip';
  const r = await dialog.showOpenDialog(win, zip
    ? { title: 'Open your Stunts zip', buttonLabel: 'Open', properties: ['openFile'], filters: [{ name: 'Stunts zip', extensions: ['zip'] }] }
    : { title: 'Open your Stunts folder', buttonLabel: 'Open', properties: ['openDirectory'] });
  return r.canceled || !r.filePaths.length ? null : readGame(r.filePaths[0]);
  } finally { picking = false; }
});

// your copies where the app looks first (places.js), so that you needn't pick one: [{ path, mark }], and the files of one of them by its
// mark. all: in your home folder and Documents too (not on a Mac, which asks you first)
const foundBy = new Map();
ipcMain.handle('find-game', (e, all) => {
  if (selftest) return [];
  const mac = process.platform === 'darwin', h = app.getPath('home'), at = n => { try { return app.getPath(n); } catch (_) { return null; } };
  const l = places.game({ base: BASE, data: app.getPath('userData'), home: mac ? null : h, documents: mac ? [] : [at('documents'), path.join(h, 'Documents')],   // (a Linux without its folders set up says home for both)
    all: !!all, quiet: mac ? ['Desktop', 'Downloads', 'Documents'].map(n => path.join(h, n)) : [] });
  for (const g of l) { if (!foundBy.has(g.mark)) log('found a copy', g.path); foundBy.set(g.mark, g.path); } return l;
});
// (your MT-32's ROM files from the Stunts folder, places.js: [{ name, data }])
ipcMain.handle('find-roms', () => {
  if (selftest) return [];
  const h = app.getPath('home'), l = places.roms({ base: BASE, data: app.getPath('userData'), quiet: process.platform === 'darwin' ? ['Desktop', 'Downloads', 'Documents'].map(n => path.join(h, n)) : [] });
  return l.map(p => { try { return { name: path.basename(p), data: fs.readFileSync(p) }; } catch (err) { log('left out', p, String(err)); return null; } }).filter(Boolean);
});
ipcMain.handle('read-found', (e, mark) => (foundBy.has(mark) ? readGame(foundBy.get(mark)) : null));

// map.json (the names and places the game's code is translated by, from the Restunts disassembly) isn't in the app's
// download: the first time, it comes from the site, as it does for the website, and is kept beside the app's settings
const MAP_URL = 'https://stunts-recomp.pages.dev/stunts/';
// (name: map.json, or, issue 10, maps.json, the list of the other versions' maps, and one of those, map-<id>.json)
async function mapJson(name) {
  const keep = path.join(app.getPath('userData'), name.replace(/\.json$/, '') + '-' + app.getVersion() + '.json');
  if (fs.existsSync(keep) && fs.statSync(keep).size > 4) try { const b = fs.readFileSync(keep); JSON.parse(b); return b; } catch (_) {}   // (an empty list, {}, or a file cut short is asked for again)
  const r = await fetch(MAP_URL + name);
  if (!r.ok) throw new Error(name + ': ' + r.status);
  const b = Buffer.from(await r.arrayBuffer());
  JSON.parse(b);   // (a network's own page in its place: not kept)
  if (b.length > 4) try { fs.writeFileSync(keep + '.tmp', b); fs.renameSync(keep + '.tmp', keep); } catch (_) {}
  return b;
}

function serve() {
  protocol.handle('app', async req => {
    const u = new URL(req.url);
    let p = decodeURIComponent(u.pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.normalize(path.join(SITE, p));
    const mj = /^\/stunts\/(map(?:s|-[a-z0-9]+)?\.json)$/.exec(p);
    if (mj && !fs.existsSync(f)) {
      try { return new Response(await mapJson(mj[1]), { headers: Object.assign({ 'Content-Type': 'application/json' }, ISOLATED) }); }
      catch (e) { log(mj[1] + ' fetch failed', String(e)); if (mj[1] !== 'map.json') return new Response('Not found', { status: 404 }); return new Response('map.json could not be fetched: connect to the internet once, then start again', { status: 503 }); }
    }
    if (!f.startsWith(SITE + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return new Response('Not found', { status: 404 });
    return new Response(fs.readFileSync(f), { headers: Object.assign({ 'Content-Type': TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream' }, ISOLATED) });
  });
}

// the window where you left it: its size, place and whether it was fullscreen, kept beside the app's settings
const BOUNDS = () => path.join(app.getPath('userData'), 'window.json');
function lastBounds() { try { return JSON.parse(fs.readFileSync(BOUNDS(), 'utf8')); } catch (_) { return {}; } }
function keepBounds(win) {
  let t = null;
  const save = () => { clearTimeout(t); t = setTimeout(() => { try { fs.writeFileSync(BOUNDS(), JSON.stringify(Object.assign(win.isFullScreen() ? lastBounds() : win.getNormalBounds(), { full: win.isFullScreen() }))); } catch (_) {} }, 400); };
  for (const ev of ['resize', 'move', 'enter-full-screen', 'leave-full-screen']) win.on(ev, save);
}

// what the page may ask of the app besides your game's files: its version, and the window fullscreen or not
ipcMain.handle('version', () => app.getVersion());
ipcMain.handle('quit', () => app.quit());   // (the front page's Quit, and the game's own exit to DOS)
ipcMain.handle('fullscreen', (e, on) => { const w = BrowserWindow.fromWebContents(e.sender); if (w) w.setFullScreen(on === 'toggle' ? !w.isFullScreen() : !!on); });   // ('toggle': the game's F and Alt+Enter)

function about(win) {
  dialog.showMessageBox(win, {
    type: 'none', title: 'About Stunts HD', message: 'Stunts HD ' + app.getVersion(),
    detail: 'Stunts / 4D Sports Driving (1990), recompiled and redrawn in HD. Your own copy of the game is needed: none of it is included.\n\n'
      + 'Open source (MIT): github.com/mr-finster/stunts-hd\nPlay in the browser: stunts-recomp.pages.dev\n\n'
      + 'Stunts © 1990 Distinctive Software / Broderbund. Not affiliated with or endorsed by them. Built on the Restunts project\'s reverse engineering; three.js (MIT).',
    buttons: ['OK', 'GitHub', 'Website'], defaultId: 0,
  }).then(r => { if (r.response === 1) shell.openExternal('https://github.com/mr-finster/stunts-hd'); if (r.response === 2) shell.openExternal('https://stunts-recomp.pages.dev/'); });
}

// the app's menu: About, the welcome screen again (to change your copy or its options), fullscreen
function menu(win) {
  const mac = process.platform === 'darwin';
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{ label: 'Stunts HD', submenu: [{ label: 'About Stunts HD', click: () => about(win) }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] }] : []),
    { label: 'Game', submenu: [
      { label: 'Welcome Screen', accelerator: 'CmdOrCtrl+Shift+H', click: () => win.loadURL('app://stunts/stunts/?welcome') },
      { label: 'Toggle Fullscreen', accelerator: mac ? 'Ctrl+Cmd+F' : 'F11', click: () => win.setFullScreen(!win.isFullScreen()) },
      ...(mac ? [] : [{ type: 'separator' }, { label: 'About Stunts HD', click: () => about(win) }, { role: 'quit' }]),
    ] },
    ...(process.platform === 'darwin' ? [{ role: 'editMenu' }] : []),   // (a Mac's Cmd+C and Cmd+V work by it, in Import / Export)
    { role: 'windowMenu' },
  ]));
}

function open() {
  const b = lastBounds();
  const win = new BrowserWindow({
    // (in Game Mode the window is fullscreen and showing from the moment it appears: gamescope gives the focus to a window
    // as it first shows, and one going fullscreen later stayed behind Steam's screen; no remembered place there)
    width: b.width || 1280, height: b.height || 800, x: GAMESCOPE ? undefined : b.x, y: GAMESCOPE ? undefined : b.y, fullscreen: GAMESCOPE || (!!b.full && !selftest),
    minWidth: 640, minHeight: 400, backgroundColor: '#04061a', title: 'Stunts HD', show: !selftest,
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  // links out (YouTube, Buy Me a Coffee, the other ports) open in the browser, not in the game's window
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) { e.preventDefault(); shell.openExternal(url); } });
  keepBounds(win); menu(win);
  win.once('ready-to-show', () => log('window ready'));
  win.webContents.on('did-finish-load', () => log('page loaded', win.webContents.getURL()));
  win.webContents.on('did-fail-load', (e, code, desc, url) => log('page failed', code, desc, url));
  win.webContents.on('render-process-gone', (e, d) => log('page process gone', d));
  win.webContents.on('console-message', (e, level, msg) => { if (level >= 2) log('page', msg.slice(0, 400)); });
  app.getGPUInfo('basic').then(g => log('gpu', g.gpuDevice || g)).catch(() => {});
  win.loadURL('app://stunts/stunts/' + (selftest ? '?welcome' : ''));   // (the selftest: always the front page, whatever its Skip says)
  if (cannot) dialog.showMessageBox(win, { type: 'warning', title: 'Stunts HD', message: 'Your saves can\'t be opened', detail: 'The app can\'t write to its folder\n' + cannot + '\n\nYour settings, tracks and replays are safe in it, but are not shown now, and what you save now is kept in another place. Allow writing to that folder, then start again.', buttons: ['OK'] });
  if (selftest) runSelftest(win);
}

async function runSelftest(win) {
  const js = s => win.webContents.executeJavaScript(s, true);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const log = (...a) => console.log('[selftest]', ...a);
  const fail = m => { log('FAIL', m); app.exit(1); };
  try {
    await new Promise(r => win.webContents.once('did-finish-load', r));
    await sleep(2500);
    log('isolated', await js('self.crossOriginIsolated'), 'host', await js('!!window.stuntsHost'));
    win.show(); await sleep(800);
    const shot = async name => { const img = await win.webContents.capturePage(); const f = path.join(app.getPath('temp'), 'stunts-selftest-' + name + '.png'); fs.writeFileSync(f, img.toPNG()); log('screenshot', f); };
    await shot('welcome');
    if (!await js('!!document.getElementById("su-open")')) return fail('no Open your Stunts folder button');
    await js('document.getElementById("su-open").click()');
    for (let i = 0; i < 60 && !await js('document.getElementById("setup").classList.contains("armed")'); i++) await sleep(500);
    log('status', await js('document.getElementById("su-status").innerText'));
    await sleep(500); await shot('ready');
    const about = 'document.querySelector("#setup nav.more .info:nth-last-child(2) > button")';   // the About panel (the last button is Quit), open for a picture, then closed
    await js(about + '.click()'); await sleep(1200); await shot('about'); await js(about + '.click()'); await sleep(300);
    if (!await js('document.getElementById("setup").classList.contains("armed")')) return fail('the game was not taken');
    await js('document.getElementById("su-start").click()');
    for (let i = 0; i < 60 && !await js('typeof view !== "undefined" && typeof mem !== "undefined"'); i++) await sleep(500);
    await js(`window.__kd = (c, d) => dispatchEvent(new KeyboardEvent(d ? 'keydown' : 'keyup', { code: c, key: c })); window.__tap = async c => { __kd(c, 1); await new Promise(r => setTimeout(r, 90)); __kd(c, 0); }; 1`);
    for (let i = 0; i < 120 && await js('!!document.getElementById("loading") || !scr.some(c => c)'); i++) await sleep(250);   // (the loading screen)
    await sleep(3000); await js('__tap("Enter")'); await sleep(4500); await js('__tap("Enter")');
    for (let i = 0; i < 120 && !await js('!!(view.cur && view.cur.cam)'); i++) await sleep(250);
    const racing = await js('!!(view.cur && view.cur.cam)');
    log('racing', racing);
    await js('window.__kd("ArrowUp", 1), 1'); await sleep(3000);
    // how it runs: frames a second over 3 s, the GPU's state and renderer (a slow app is a software-drawn one)
    win.show(); win.focus(); await sleep(1000);
    log('game frames a second', await js('new Promise(r => { const I = new Int32Array(scene), a = Atomics.load(I, 1); setTimeout(() => r(Math.round((Atomics.load(I, 1) - a) / 3)), 3000); })'));
    log('fps', await js('new Promise(r => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else r(Math.round(n / 3)); }; requestAnimationFrame(f); })'));
    log('gpu', JSON.stringify(app.getGPUFeatureStatus()));
    log('renderer', await js('(() => { const g = document.createElement("canvas").getContext("webgl2"); const d = g && g.getExtension("WEBGL_debug_renderer_info"); return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : "none"; })()'));
    // F: fullscreen, as on the website (a real key press: the page's fullscreen request needs one)
    win.show(); win.focus();
    for (const type of ['keyDown', 'char', 'keyUp']) win.webContents.sendInputEvent({ type, keyCode: 'F' });
    await sleep(1500);
    log('fullscreen', await js('!!document.fullscreenElement'), win.isFullScreen());
    for (const type of ['keyDown', 'char', 'keyUp']) win.webContents.sendInputEvent({ type, keyCode: 'F' });
    await sleep(1500);
    log('fullscreen after a second F', await js('!!document.fullscreenElement'), win.isFullScreen());
    const img = await win.webContents.capturePage();
    const out = path.join(app.getPath('temp'), 'stunts-selftest.png'); fs.writeFileSync(out, img.toPNG()); log('screenshot', out);
    app.exit(racing ? 0 : 1);
  } catch (e) { fail(e.stack || e); }
}

app.whenReady().then(() => { serve(); open(); });
app.on('window-all-closed', () => app.quit());
