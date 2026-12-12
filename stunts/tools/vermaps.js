// Dev tool (issue 10: other versions of the game): makes the maps of the other versions the page takes, from your own
// copies of them, as tools/mkmap.py makes map.json for Stunts 1.1. Nothing made here is kept in the repository.
//   node stunts/tools/vermaps.js            every folder in vendor/versions/ (one version's files each, unzipped)
// For each: tools/mapxfer.js carries map.json over to that version's program -> stunts/map-<folder>.json (+ its report
// beside it, .txt), and stunts/maps.json lists them by the program's checksum: boot.js reads that list, and a copy whose
// program is in it is translated with its own map. A version whose map could not be made whole (a procedure the page
// uses not found, or instructions not translated beyond 1.1's own one) is left out, and said so.
'use strict';
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const HERE = __dirname, SRC = path.join(HERE, '..'), ROOT = path.join(SRC, '..'), VERS = path.join(ROOT, 'vendor', 'versions');
// (the releases by the size of their MCGA.COD, as the welcome screen names them: setup.js)
const NAMES = { 42978: 'Stunts 1.0 (October 1990)', 70850: '4D Sports Driving (December 1990)', 48719: '4D Sports Driving (February 1991)' };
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
  const whole = r.status === 0 && m && m.sum && m.ver && m.ver.img && lost && +lost[1] === 0 && untr && +untr[1] <= 1;
  if (!whole) { console.log(`${d}: ${name}: NOT whole, left out (see ${path.relative(ROOT, rep)})`); if (fs.existsSync(out)) fs.unlinkSync(out); continue; }
  list[m.ver.img] = { file: path.basename(out), name };
  console.log(`${d}: ${name}: ${path.basename(out)}`);
}
fs.writeFileSync(path.join(SRC, 'maps.json'), JSON.stringify(list));
console.log(`maps.json: ${Object.keys(list).length} other version${Object.keys(list).length === 1 ? '' : 's'}`);
