// Dev tool (issue 10: other versions of the game): makes the maps of the other versions the page takes, from your own
// copies of them, as tools/mkmap.py makes map.json for Stunts 1.1. Nothing made here is kept in the repository.
//   node stunts/tools/vermaps.js            every folder in vendor/versions/ (one version's files each, unzipped)
// For each: tools/mapxfer.js carries map.json over to that version's program -> stunts/map-<folder>.json (+ its report
// beside it, .txt), and stunts/maps.json lists them by the program's checksum: boot.js reads that list, and a copy whose
// program is in it is translated with its own map. A version whose map could not be made whole (a procedure the page
// uses not found, or instructions not translated beyond 1.1's own one) is left out, and said so.
// A version can lack a procedure of 1.1 for good (issue 10: December 1990 has no audioresource_get_dword, its sound
// code reads the resource in line). Such a procedure is a stub in that version's map, one untranslated line each.
// The gate stays as tight as before for everything else: a version may lack exactly the procedures listed for it in
// ABSENT below, each with why, and only where mapxfer found that nothing placed in that version can reach the stub
// (its report: "reached by nothing"; the map's ver.absent).
'use strict';
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const HERE = __dirname, SRC = path.join(HERE, '..'), ROOT = path.join(SRC, '..'), VERS = path.join(ROOT, 'vendor', 'versions');
// (the releases by the size of their MCGA.COD, as the welcome screen names them: setup.js)
const NAMES = { 42978: 'Stunts 1.0 (October 1990)', 70850: '4D Sports Driving (December 1990)', 48719: '4D Sports Driving (February 1991)' };
const AUDIORES = "1.1's sound code calls it to read a resource; this version's reads it in line (audio_init_chunk: les bx, [bp-4] / mov ax, es:[bx] where 1.1 calls)";
const UNUSED = 'nobody calls it in 1.1 either, and this version has no code between its neighbours';
const ABSENT = {
  '4D Sports Driving (December 1990)': {
    audioresource_get_dword: AUDIORES, audioresource_get_word: AUDIORES, audioresource_copy_4_bytes: AUDIORES,
    nopsub_3215A: "an unused drawing stub of seg012, called only by nopsub_3219D, which this version has in a shorter form of its own",
    nopsub_3216C: "an unused drawing stub of seg012, called only by nopsub_3219D, which this version has in a shorter form of its own",
    nopsub_322B4: UNUSED, nopsub_37750: UNUSED, sub_37C38: UNUSED,
  },
};
const list = {};
for (const f of fs.readdirSync(SRC)) if (/^map-.*\.(json|txt)$/.test(f)) fs.unlinkSync(path.join(SRC, f));
for (const d of fs.existsSync(VERS) ? fs.readdirSync(VERS).sort() : []) {
  const dir = path.join(VERS, d); if (!fs.statSync(dir).isDirectory()) continue;
  const cod = fs.readdirSync(dir).find(n => n.toUpperCase() === 'MCGA.COD');
  const name = (cod && NAMES[fs.statSync(path.join(dir, cod)).size]) || d, id = d.toLowerCase().replace(/[^a-z0-9]+/g, ''), out = path.join(SRC, `map-${id}.json`), rep = out.replace(/json$/, 'txt');
  const r = spawnSync(process.execPath, [path.join(HERE, 'mapxfer.js'), path.join(SRC, 'map.json'), path.join(ROOT, 'vendor', 'restunts', 'stunts'), dir, out, rep], { env: Object.assign({}, process.env, { MAPXFER_NAME: name }), encoding: 'utf8' });
  let m = null; try { m = JSON.parse(fs.readFileSync(out, 'utf8')); } catch (_) {}
  const text = fs.existsSync(rep) ? fs.readFileSync(rep, 'utf8') : '';
  const lost = /procedures: \d+ exact, \d+ changed, (\d+) not found; of/.exec(text), untr = /(\d+) instructions not translated/.exec(text);
  const textNot = /instructions the map gives as text[^\n]*?: \d+ placed, (\d+) not/.exec(text);
  const gone = /procedures: \d+ exact, \d+ changed \(lined up\), (\d+) not found/.exec(text), absent = (m && m.ver && m.ver.absent) || [], may = ABSENT[name] || {};
  const notAllowed = absent.filter(n => !may[n]), pageUses = new Set((/\n {6}not found: (.*)/.exec(text) || [0, ''])[1].split(', ').filter(Boolean));
  // (every procedure not found must be one nothing reaches, and one this version is allowed to lack; a procedure the
  // page uses may be among them only by that same allowance; and nothing else may be left untranslated)
  const whole = r.status === 0 && m && m.sum && m.ver && m.ver.img && lost && gone && +gone[1] === absent.length && !notAllowed.length
    && [...pageUses].every(n => may[n]) && +lost[1] === pageUses.size && untr && +untr[1] <= 1 + absent.length
    // (and every instruction the map gives as text has its place: our own changes to the game are among them. December
    // 1990's replays started with the in-car camera, the page's chase camera lost with one such line, issue 10)
    && textNot && +textNot[1] === 0;
  if (!whole) { console.log(`${d}: ${name}: NOT whole, left out (see ${path.relative(ROOT, rep)})` + (notAllowed.length ? `; not found, and not on its list of what it may lack: ${notAllowed.slice(0, 8).join(', ')}${notAllowed.length > 8 ? ', ...' : ''}` : '')); if (fs.existsSync(out)) fs.unlinkSync(out); continue; }

  list[m.ver.img] = { file: path.basename(out), name };
  console.log(`${d}: ${name}: ${path.basename(out)}`);
  for (const n of absent) console.log(`  lacks ${n}: ${may[n]}`);
}
fs.writeFileSync(path.join(SRC, 'maps.json'), JSON.stringify(list));
console.log(`maps.json: ${Object.keys(list).length} other version${Object.keys(list).length === 1 ? '' : 's'}`);
