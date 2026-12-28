// The game's code, made in this browser from your own copy: the program (exefile.js) translated with the map
// (map.json: names and places only, see tools/mkmap.py) by translate.js, checked against the map's checksum of the
// translation, then loaded as a script the page and the worker both run.
//   StuntsBoot.code(files, exe) -> Promise of { url, procs, version } (exe: a GAME.EXE's bytes, for the developer copy);
//   rejects with a message for the player when the files are not a Stunts 1.1 the map fits
'use strict';
(function (root) {
  let map = null, made = null;
  // (503: the desktop app's own word that the map could not be fetched, no internet at the first start: said as it is)
  const get = f => fetch(f + '?v=__BUILD__').catch(() => { throw Object.assign(new Error('The page could not be reached to build the game: check your internet connection, then pick your copy again.'), { offline: true }); }).then(async r => { if (r.status === 503 && root.stuntsHost) throw Object.assign(new Error(await r.text()), { offline: true }); if (!r.ok) throw new Error(f + ': ' + r.status); return r.json(); });
  const getMap = () => map || (map = get('map.json').catch(e => { map = null; throw e; }));   // (one that failed is asked for again)
  // (issue 10, other versions of the game: maps.json lists the other programs this site has a map for, by the program's
  // checksum (tools/vermaps.js: { checksum: { file, name } }); a copy whose program is listed is translated with that
  // map, checked against that map's own checksum as 1.1 is. No list, or the program not in it: map.json, as before)
  let others = null; const maps = {};
  const getOthers = () => others || (others = get('maps.json').catch(() => { others = null; return {}; }));
  const hex = b => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
  async function sha256(text) {
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
    return Array.from(h, b => b.toString(16).padStart(2, '0')).join('');
  }
  async function code(files, exe) {
    if (made && made.from === (exe || files)) return made;   // (made once per copy: a different copy is checked and made afresh)
    const prog = StuntsExe.fromFiles(exe ? { 'GAME.EXE': exe } : files);
    if (!prog) throw new Error("The game's program is missing: the zip needs GAME.EXE, or EGA.CMN and the MCGA files (MCGA.HDR, MCGA.DIF, MCGA.COD).");
    const other = (await getOthers())[hex(await crypto.subtle.digest('SHA-256', prog.img))] || null;
    const m = await (other ? maps[other.file] || (maps[other.file] = get(other.file).catch(e => { maps[other.file] = null; throw e; })) : getMap()), t0 = performance.now();
    let out;
    try { out = StuntsTranslate(prog, m); } catch (_) { out = null; }
    if (!out || await sha256(out.source) !== m.sum)
      throw new Error("This copy's program is not the Stunts 1.1 this page knows (it may be another version, or changed). Try the files of an original Stunts 1.1.");
    console.log('[boot] game code translated from your copy in', Math.round(performance.now() - t0), 'ms:', out.procs, 'procs');
    if (made) URL.revokeObjectURL(made.url);
    made = { url: URL.createObjectURL(new Blob([out.source], { type: 'text/javascript' })), procs: out.procs, from: exe || files , version: other ? other.name : 'Stunts 1.1' };
    return made;
  }
  // (others(): the names of the other versions on offer, for the welcome screen)
  root.StuntsBoot = { code, others: () => getOthers().then(o => Object.values(o).map(e => e.name)) };
})(self);
