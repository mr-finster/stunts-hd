// node desktop/places.test.js: where the app keeps its things and finds your copy (places.js), tried in folders made for it
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), P = require('./places.js');
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'stunts-places-')); let bad = 0, n = 0;
const ok = (what, v) => { n++; if (!v) { bad++; console.log('BAD', what); } };
const put = (f, s = 'x', t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); if (t) fs.utimesSync(f, t, t); return f; };
const played = (d, what, t) => { put(path.join(d, 'Local Storage/leveldb/000003.log'), what, t); put(path.join(d, 'Local Storage/leveldb/LOCK'), ''); put(path.join(d, 'GPUCache/a')); put(path.join(d, 'window.json'), what); return d; };
const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch (_) { return null; } }, room = s => path.join(T, s);

ok('base: folder', P.base({ platform: 'linux', execPath: '/a/Stunts HD/stunts-hd' }) === '/a/Stunts HD');
ok('base: AppImage', P.base({ platform: 'linux', execPath: '/tmp/.mount_x/stunts-hd', appimage: '/home/d/S.AppImage', appdir: '/tmp/.mount_x' }) === '/home/d');
ok('base: Mac', P.base({ platform: 'darwin', execPath: '/Applications/Stunts HD.app/Contents/MacOS/Stunts HD' }) === '/Applications');
ok('base: Mac, untrusted', P.base({ platform: 'darwin', execPath: '/private/var/x/AppTranslocation/1/d/Stunts HD.app/Contents/MacOS/Stunts HD' }) === null);

let b = room('1/app'), std = room('1/std'); fs.mkdirSync(b, { recursive: true });
ok('data: made beside the app', P.data({ base: b, platform: 'linux', standard: std }) === path.join(b, P.DATA) && fs.existsSync(path.join(b, P.DATA)) && !fs.existsSync(std));
ok('data: again the same', P.data({ base: b, platform: 'linux', standard: std }) === path.join(b, P.DATA));
b = room('2/app'); std = played(room('2/std'), 'mine'); fs.mkdirSync(b, { recursive: true }); let d = P.data({ base: b, platform: 'win32', standard: std });
ok('data: what was there comes along', d === path.join(b, P.DATA) && read(path.join(d, 'Local Storage/leveldb/000003.log')) === 'mine' && read(path.join(d, 'window.json')) === 'mine');
ok('data: not the caches nor locks', !fs.existsSync(path.join(d, 'GPUCache')) && !fs.existsSync(path.join(d, 'Local Storage/leveldb/LOCK')));
ok('data: the old one stays', read(path.join(std, 'window.json')) === 'mine' && fs.existsSync(path.join(std, 'GPUCache/a')));
b = room('3/v17'); fs.mkdirSync(b, { recursive: true }); std = played(room('3s/std'), 'old', new Date(2020, 1)); played(room('3/v15/' + P.DATA), 'older', new Date(2021, 1)); played(room('3/v16/' + P.DATA), 'last', new Date(2024, 1));
ok('data: the last played of the copies next door', read(path.join(P.data({ base: b, platform: 'linux', standard: std }), 'window.json')) === 'last');
b = room('4/app'); fs.mkdirSync(b, { recursive: true });
ok('data: Mac, the system\'s place', P.data({ base: b, platform: 'darwin', standard: 'S' }) === 'S' && !fs.existsSync(path.join(b, P.DATA)));
fs.mkdirSync(path.join(b, P.DATA)); ok('data: Mac, portable when the folder is there', P.data({ base: b, platform: 'darwin', standard: 'S' }) === path.join(b, P.DATA));
ok('data: no place known', P.data({ base: null, platform: 'darwin', standard: 'S' }) === 'S');
if (process.getuid && process.getuid()) { b = room('5/app'); fs.mkdirSync(b, { recursive: true }); fs.chmodSync(b, 0o555); ok('data: a folder that can\'t be written to', P.data({ base: b, platform: 'linux', standard: 'S' }) === 'S'); fs.chmodSync(b, 0o755); } else console.log('(as root: the folder that cannot be written to is not tried)');

ok('base: an AppImage\'s own launcher does not pass for us', P.base({ platform: 'linux', execPath: '/a/Stunts HD/stunts-hd', appimage: '/x/Heroic.AppImage', appdir: '/tmp/.mount_H' }) === '/a/Stunts HD');
b = room('6/tmp/Rar$EX1'); fs.mkdirSync(b, { recursive: true }); ok('data: started from inside a zip, the system\'s place', P.data({ base: b, platform: 'linux', standard: 'S', temp: room('6/tmp') }) === 'S' && !fs.existsSync(path.join(b, P.DATA)));
b = room('7/app'); fs.mkdirSync(b, { recursive: true }); std = played(room('7/std'), 'mine'); put(path.join(std, 'log.txt'), 'a name'); ok('data: the old log stays behind', !fs.existsSync(path.join(P.data({ base: b, platform: 'linux', standard: std }), 'log.txt')));
b = room('8/v2'); fs.mkdirSync(b, { recursive: true }); std = played(room('8s/std'), 'system', new Date(2025, 1)); played(room('8/' + P.DATA), 'above', new Date(2024, 1)); ok('data: an AppImage\'s, one folder up, before the system\'s place', read(path.join(P.data({ base: b, platform: 'linux', standard: std }), 'window.json')) === 'above');
b = room('9/dl'); played(room('9/dl/Stunts HD 1.6/' + P.DATA), 'in'); ok('data: one in a folder beside the AppImage', read(path.join(P.data({ base: b, platform: 'linux', standard: 'S' }), 'window.json')) === 'in');
b = room('10/app'); fs.mkdirSync(b, { recursive: true }); std = played(room('10/std'), 'mine'); fs.mkdirSync(room('10/far')); put(room('10/far/x'), 'linked'); fs.symlinkSync(room('10/far'), path.join(std, 'IndexedDB')); fs.symlinkSync(room('10/none'), path.join(std, 'dead')); fs.symlinkSync(std, path.join(std, 'round'));
d = P.data({ base: b, platform: 'linux', standard: std }); ok('data: a linked folder comes as a folder, dead and round ones not', d !== std && !fs.lstatSync(path.join(d, 'IndexedDB')).isSymbolicLink() && read(path.join(d, 'IndexedDB/x')) === 'linked' && !fs.existsSync(path.join(d, 'round')) && !fs.readdirSync(d).includes('dead'));
{ // two starts at once, 25 times: both the same folder, and all of it there
  const cp = require('child_process'), std2 = played(room('11/std'), 'mine'); for (let i = 0; i < 40; i++) put(path.join(std2, 'IndexedDB/f' + i), 'x'.repeat(60000)); let whole = 0; const N = 25;
  const one = b => new Promise(res => { let o = ''; const c = cp.spawn(process.execPath, ['-e', `console.log(require(${JSON.stringify(path.join(__dirname, 'places.js'))}).data(${JSON.stringify({ base: b, platform: 'linux', standard: std2 })}))`]); c.stdout.on('data', x => { o += x; }); c.on('close', () => res(o.trim())); });
  (async () => { for (let i = 0; i < N; i++) { const b2 = room('11/a' + i); fs.mkdirSync(b2); const r = await Promise.all([one(b2), one(b2)]); if (r[0] === r[1] && r[0] === path.join(b2, P.DATA) && fs.readdirSync(path.join(r[0], 'IndexedDB')).length === 40 && read(path.join(r[0], 'Local Storage/leveldb/000003.log')) && fs.readdirSync(b2).length === 1) whole++; } ok('data: two starts at once ' + whole + '/' + N, whole === N); rest(); })();
}
function rest() {
const g = (w, all = true, more = {}) => P.game({ base: room(w + '/app'), data: room(w + '/app/' + P.DATA), home: room(w + '/home'), documents: [room(w + '/home/Documents')], all, ...more }), where = (w, ...a) => g(w, ...a).map(r => path.relative(room(w), r.path)).join();
put(room('a/app/Stunts/readme.txt')); ok('game: none', !g('a').length);
put(room('a/home/Documents/Stunts 1.1/GAME.EXE'), 'one'); ok('game: Documents', where('a') === 'home/Documents/Stunts 1.1'); ok('game: not looked for there', where('a', false) === '');
put(room('a/home/STUNTS/sub/mcga.cod'), 'two'); ok('game: home before Documents, one folder down', where('a') === 'home/STUNTS,home/Documents/Stunts 1.1');
put(room('a/app/stunts.zip'), 'PK..stunts/GAME.EXE..'); put(room('a/app/Stunts/GAME.EXE'), 'three'); put(room('a/app/4D Sports/GAME.EXE'), 'four');
ok('game: beside the app first, the folder named Stunts before all', where('a') === 'app/Stunts,app/4D Sports,app/stunts.zip,home/STUNTS,home/Documents/Stunts 1.1');
const m = g('a')[0].mark; fs.utimesSync(room('a/app/Stunts/GAME.EXE'), new Date(2001, 1), new Date(2001, 1)); ok('game: the same mark, other times', g('a')[0].mark === m); put(room('a/app/Stunts/GAME.EXE'), 'thref'); ok('game: another when a file changes, its size the same', g('a')[0].mark !== m);
put(room('b/app/Stunts HD.exe')); put(room('b/app/Stunts-HD-win-x64.zip'), 'GAME.EXE'); put(room('b/app/stunts-hd/GAME.EXE')); put(room('b/home/stunts notes.zip'), 'notes'); ok('game: not the app\'s own files, nor any zip', !g('b').length);
put(room('c/app/Stunts/my.zip'), 'GAME.EXE'); ok('game: a zip put in the folder', where('c') === 'app/Stunts');
ok('game: a Mac\'s Desktop is let be', !g('c', false, { quiet: [room('c')], data: room('c/system') }).length); fs.mkdirSync(room('c/app/' + P.DATA)); ok('game: unless made portable there', g('c', false, { quiet: [room('c')] }).length === 1);
for (let i = 0; i < 2300; i++) put(room('e/Stunts/Archive/A' + i + '.RPL')); put(room('e/Stunts/ZZ.RES')); put(room('e/Stunts/GAME.EXE')); { const l = P.files(room('e/Stunts')).map(q => path.basename(q.path)); ok('files: a heap of replays leaves no game file out', l.includes('ZZ.RES') && l.includes('GAME.EXE') && l.length === 2002); }
{ const f = put(room('f/Stunts/big.zip')); fs.truncateSync(f, 1500 * 1048576); put(room('f/Stunts/setup.exe')); fs.truncateSync(room('f/Stunts/setup.exe'), 50 * 1048576); put(room('f/x/GAME.EXE')); fs.symlinkSync(room('f/x/GAME.EXE'), room('f/Stunts/GAME.EXE')); fs.symlinkSync(room('f/Stunts'), room('f/Stunts/round')); const l = P.files(room('f/Stunts')).map(q => path.basename(q.path)); ok('files: no giants, a link to a file is one, one round about is not followed', l.join() === 'GAME.EXE'); }
// the MT-32's two files
{ const rom = (f, n) => { put(room(f)); fs.truncateSync(room(f), n); return room(f); }, at = o => P.roms({ base: room('g'), data: room('g/' + P.DATA), ...o }).map(q => path.relative(room('g'), q)).join();
  fs.mkdirSync(room('g/Stunts'), { recursive: true }); ok('roms: none', at() === '');
  rom('g/Stunts/other.rom', 65536); rom('g/Stunts/my roms/MT32_PCM.ROM', 524288); rom('g/Stunts/mt32_control.rom', 65536); rom('g/Stunts/GAME.RES', 65536); rom('g/Stunts/small.rom', 1000); rom('g/Elsewhere/MT32_PCM.ROM', 524288);
  ok('roms: one of each, those named so first', at() === ['Stunts/mt32_control.rom', 'Stunts/my roms/MT32_PCM.ROM'].map(q => path.normalize(q)).join());
  ok('roms: no matter to the copy of the game', !P.files(room('g/Stunts')).some(q => /rom$/i.test(q.path)));
  ok('roms: not in a folder a Mac would ask about', at({ data: room('h'), quiet: [room('g')] }) === ''); ok('roms: no place known', P.roms({ base: null, data: null }).length === 0); }
fs.rmSync(T, { recursive: true, force: true }); console.log(`${n - bad} of ${n} right`); process.exit(bad ? 1 : 0);
}
