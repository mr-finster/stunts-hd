// The tracks of the Random track box stay the same: a code sent to a friend (R1-000-WILDFOX) has to make the same track in every version that takes it.
//   node stunts/tools/trkgen.test.js        (print: the sums as they are now, to be put in here. Then the code's letter, R1 in trkrnd.js, has to go up too)
'use strict';
require('../trkgen.js');
const G = globalThis.StuntsTrackGen, SUMS = '45f9934d 36534e41 e7172d16 df874af5 3b711e54 0dea888e 31741e14 d331d879 d025cde1 f732b4ce a5ac7058 0cff76f2 564d4ab1 35bcb16b bd29f098 19f27c90 d37b4de2 736462d7 4bde74b5 213131d9 572d745d 193b970a 2f4194fb de579ec7';
const sum = d => { let h = 0x811c9dc5; for (const b of d) h = Math.imul(h ^ b, 0x01000193); return (h >>> 0).toString(16).padStart(8, '0'); };
const all = []; for (const size of G.SIZES) for (const [i, vibe] of G.VIBES.entries()) { const o = { seed: 'WILDFOX' + i, size, vibe, level: G.LEVELS[i % 3] }; if (i % 2) o[G.EXTRAS[i % 5]] = 'lots'; if (i === 4) o.place = 'desert'; all.push(sum(G(o).data)); }
if (process.argv[2] === 'print') { console.log(all.join(' ')); process.exit(0); }
const want = SUMS.split(' '), bad = all.filter((s, i) => s !== want[i]).length; console.log((all.length - bad) + ' of ' + all.length + ' tracks as they were'); process.exit(bad ? 1 : 0);
