// Where the app keeps its things, and where it looks for your copy of the game. (No Electron in here: tried by itself, places.test.js)
//   base(...)   the folder the app stands in, or null when it can't be told
//   data(...)   the folder its settings, saves and copy of the game go in: "Stunts HD Data" beside the app, so it is portable
//   game(...)   your copies that lie where the app looks first: [{ path, mark }]
//   files(...)  the game's files in a folder: [{ path, size }]
'use strict';
const path = require('path'), fs = require('fs');
const DATA = 'Stunts HD Data';

// (an AppImage runs from a place of its own that goes away again: the file itself says where it is. A Mac opens an app it
// has not been told to trust from a hidden copy, whose neighbours are not yours)
function base({ platform, execPath, appimage, appdir }) {
  // (APPIMAGE is handed on to all that an AppImage starts, a launcher or a file manager too: ours only when we run from inside it)
  if (platform === 'linux') return path.dirname(appimage && appdir && real(execPath).startsWith(real(appdir) + path.sep) ? appimage : execPath);
  if (platform !== 'darwin') return path.dirname(execPath);
  return /\/AppTranslocation\//.test(execPath) ? null : path.resolve(path.dirname(execPath), '../../..');
}

const real = p => { try { return fs.realpathSync.native(p); } catch (_) { return path.resolve(p); } };
const isDir = p => { try { return fs.statSync(p).isDirectory(); } catch (_) { return false; } };
const list = d => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return []; } };
const writable = d => { const f = path.join(d, '.stunts-hd-' + process.pid); try { fs.writeFileSync(f, ''); fs.unlinkSync(f); return true; } catch (_) { return false; } };
// (when the game was last played from a data folder: its page storage's newest file; 0 with none)
const used = d => { let t = 0; const s = path.join(d, 'Local Storage', 'leveldb'); for (const e of list(s)) try { t = Math.max(t, fs.statSync(path.join(s, e.name)).mtimeMs); } catch (_) {} return t; };
// (what a browser makes again by itself, and the marks of one that is running)
const LEAVE = /^(Cache|Code Cache|GPUCache|Dawn.*|Shared Dictionary|Crashpad|blob_storage|Singleton.*|lockfile|.*\.lock|log\.txt)$/i;   // (nor the log: a new one begins)

// beside the app, when that can be written to; else, and on a Mac (an app there stands among all the others, in
// Applications), the system's own place (standard), unless a folder of that name is put beside it. The first time, what
// you have already comes along: from another copy of the app next door (the folders beside this one, above it or in it), the
// one last used, or else from the system's place. It is copied: the old one stays as it was. (warn: told to the player)
function data({ base: b, platform, standard, temp, log = () => {}, warn = () => {} }) {
  if (!b) return standard;
  // (started from inside a zip: the program that opened it unpacks it to a folder that it empties afterwards)
  const low = p => (platform === 'win32' ? p.toLowerCase() : p); if (temp && (low(real(b)) + path.sep).startsWith(low(real(temp)) + path.sep)) { log('a temporary folder: nothing kept beside the app'); return standard; }
  const d = path.join(b, DATA);
  if (isDir(d)) { if (writable(d)) return d; log('data folder cannot be written to', d); warn(d); return standard; }
  if (platform === 'darwin' || !writable(b)) return standard;
  const up = path.dirname(b), near = up === b ? [] : [up, ...list(up).filter(e => e.isDirectory()).map(e => path.join(up, e.name))].filter(p => p !== b);
  for (const e of list(b)) if (e.isDirectory()) near.push(path.join(b, e.name));
  const old = near.map(p => path.join(p, DATA)).map(p => ({ p, t: used(p) })).filter(o => o.t).sort((x, y) => y.t - x.t)[0] || (used(standard) ? { p: standard } : null);
  // (a folder of this start's own, whole before it gets its name: the app may be started twice at once)
  const part = d + '.part-' + process.pid, gone = p => { try { fs.rmSync(p, { recursive: true, force: true }); } catch (_) {} };
  for (const e of list(b)) if (e.isDirectory() && e.name.startsWith(DATA + '.part-')) { const p = path.join(b, e.name); try { if (Date.now() - fs.statSync(p).mtimeMs > 3600000) gone(p); } catch (_) {} }   // (one left by a start cut short)
  // (links are copied as what they lead to; one that leads nowhere, or round to a folder it lies in, is left out)
  const take = f => { if (/^LOCK$/.test(path.basename(f))) return false; try { return !fs.lstatSync(f).isSymbolicLink() || fs.existsSync(f) && !(path.resolve(f) + path.sep).startsWith(real(f) + path.sep); } catch (_) { return false; } };
  try {
    fs.mkdirSync(part);
    if (old) for (const e of list(old.p)) if (!LEAVE.test(e.name)) fs.cpSync(path.join(old.p, e.name), path.join(part, e.name), { recursive: true, dereference: true, filter: take });
    fs.renameSync(part, d); log('data folder made', old ? 'from ' + old.p : 'empty'); return d;
  } catch (err) { gone(part); if (isDir(d) && writable(d)) { log('data folder made by another start'); return d; } log('data folder not made', String(err)); return standard; }
}

// ---- your copy of the game: a folder or a zip whose name begins with Stunts or 4D Sports, with the game's program in it
const NAME = /^(stunts|4d[ ._-]?sports)/i, OURS = /^stunts[ ._-]?hd/i, PROGRAM = /^(GAME\.EXE|MCGA\.COD)$/i;
// the game's files, as the welcome screen reads them. Large ones are none of them: a zip up to 200 MB, anything else up to 8
const GAME_FILE = /\.(RES|P3S|3SH|PVS|VSH|XVS|PES|ESH|PRE|FNT|TRK|RPL|DRV|VCE|SFX|KMS|PLB|TD|HIG|EXE|CMN|HDR|DIF|COD|ZIP)$/i, OWN = /\.(TRK|RPL)$/i;
const fits = (n, size) => size <= (/\.zip$/i.test(n) ? 200 : 8) * 1048576;
// [{ path, size }]: a folder's own files before those of the folders in it, five down; at most 2,000 tracks and replays, 2,000 others and
// 300 MB, so that a great heap of the ones never leaves the others out
function files(d, log = () => {}) {
  const out = []; let own = 0, other = 0, sum = 0;
  const walk = (dir, depth) => {
    const l = list(dir).sort((x, y) => (x.name < y.name ? -1 : 1));
    for (const e of l) {
      if (e.isDirectory() || !GAME_FILE.test(e.name)) continue; const f = path.join(dir, e.name); let s; try { s = fs.statSync(f); } catch (_) { continue; } if (!s.isFile()) continue;   // (a link to a file is one)
      if (!fits(e.name, s.size) || sum + s.size > 300 * 1048576 || (OWN.test(e.name) ? own >= 2000 : other >= 2000)) { log('left out', f, s.size); continue; }
      if (OWN.test(e.name)) own++; else other++; sum += s.size; out.push({ path: f, size: s.size });
    }
    if (depth < 4) for (const e of l) if (e.isDirectory() && !e.name.startsWith('.')) walk(path.join(dir, e.name), depth + 1);
  };
  walk(d, 0); return out;
}
// (the end of a file, up to 1 MB: of a zip its list, with every name, size and checksum)
function end(f) { let h = null; try { const n = fs.statSync(f).size; h = fs.openSync(f, 'r'); const b = Buffer.alloc(Math.min(n, 1 << 20)); fs.readSync(h, b, 0, b.length, n - b.length); return b; } catch (_) { return null; } finally { if (h !== null) fs.closeSync(h); } }
const inZip = f => { const b = end(f); return !!b && /(^|[^A-Z0-9_])(GAME\.EXE|MCGA\.COD)/i.test(b.toString('latin1')); };
// (mark: another one when what is in it changes; not when it is only copied or unpacked again)
function look(p) {
  const dir = isDir(p); let l;
  if (dir) l = files(p); else try { const s = fs.statSync(p); l = /\.zip$/i.test(p) && s.isFile() && fits(p, s.size) ? [{ path: p, size: s.size }] : []; } catch (_) { l = []; }
  if (!l.some(q => PROGRAM.test(path.basename(q.path)) || /\.zip$/i.test(q.path) && inZip(q.path))) return null;
  const h = require('crypto').createHash('sha1'); for (const q of l) h.update(path.relative(path.dirname(p), q.path) + '\0' + q.size + '\0').update(end(q.path) || '');
  return { path: p, mark: h.digest('hex') };
}
// every copy found, the best place first (at most 8: the page tries them till one is whole): beside the app and in its data folder; with all,
// also in your home folder and Documents. (quiet: folders not to be looked into, a Mac's Desktop and the like, for which it would ask you)
function game({ base: b, data: d, home, documents, all, quiet = [] }) {
  const out = [];
  for (const w of [...new Set([b, d, ...(all ? [home].concat(documents) : [])].filter(Boolean))]) {
    if (quiet.some(q => w === q || w.startsWith(q + path.sep)) && !(w === b && d === path.join(b, DATA))) continue;
    const l = list(w).filter(e => NAME.test(e.name) && !OURS.test(e.name)).map(e => ({ n: e.name, dir: isDir(path.join(w, e.name)) }));
    l.sort((x, y) => (/^stunts$/i.test(y.n) - /^stunts$/i.test(x.n)) || (y.dir - x.dir) || (/^stunts/i.test(y.n) - /^stunts/i.test(x.n)) || (x.n.toLowerCase() < y.n.toLowerCase() ? -1 : 1));
    for (const e of l) { if (out.length >= 8) return out; const g = look(path.join(w, e.n)); if (g && !out.some(o => o.mark === g.mark)) out.push(g); }
  }
  return out;
}
// your Roland MT-32's two ROM files, put in the Stunts folder (beside the app or in its data folder) with the game or in a folder in it: told by
// their sizes, 64 KB and 512 KB, as where they are dropped on the game (setup.js, storeRoms). [path], one of each at most, those named MT32 first
function roms({ base: b, data: d, quiet = [] }) {
  const all = [], walk = (dir, depth) => { for (const e of list(dir)) { if (e.name.startsWith('.')) continue; const f = path.join(dir, e.name);
    if (e.isDirectory()) { if (depth < 2) walk(f, depth + 1); } else if (/\.rom$/i.test(e.name)) try { const s = fs.statSync(f); if (s.isFile() && (s.size === 65536 || s.size === 524288)) all.push({ f, size: s.size, own: /^mt.?32/i.test(e.name) }); } catch (_) {} } };
  for (const w of [...new Set([b, d].filter(Boolean))]) {
    if (quiet.some(q => w === q || w.startsWith(q + path.sep)) && !(w === b && d === path.join(b, DATA))) continue;
    for (const e of list(w)) if (NAME.test(e.name) && !OURS.test(e.name) && isDir(path.join(w, e.name))) walk(path.join(w, e.name), 0);
  }
  return [65536, 524288].map(n => all.filter(q => q.size === n).sort((x, y) => y.own - x.own)[0]).filter(Boolean).map(q => q.f);
}
module.exports = { DATA, base, data, game, files, fits, roms };
