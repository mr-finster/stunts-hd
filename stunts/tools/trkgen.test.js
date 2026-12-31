// The tracks of the Random track box stay the same: a code sent to a friend (R1-000-WILDFOX) has to make the same track in every version that takes it.
//   node stunts/tools/trkgen.test.js        (print: the sums as they are now, to be put in here. Then the code's letter, R1 in trkrnd.js, has to go up too)
'use strict';
require('../trkgen.js');
const G = globalThis.StuntsTrackGen, SUMS = '987a594d 26f40363 271f1454 6e9589fa 50133a11 ead6cc86 27f8e48f 12582fac 6e650cfc 9a087b0f 7fce95db dcce2278 850d34c4 203fc158 bfdcca8e 477d648a bbb709e7 bb1f6ca6 7cbaa1f1 6c859345 045d928c d8293e2c 568a6203 411c27b8';
const sum = d => { let h = 0x811c9dc5; for (const b of d) h = Math.imul(h ^ b, 0x01000193); return (h >>> 0).toString(16).padStart(8, '0'); };
const all = []; for (const size of G.SIZES) for (const [i, vibe] of G.VIBES.entries()) { const o = { seed: 'WILDFOX' + i, size, vibe, level: G.LEVELS[i % 3] }; if (i % 2) o[G.EXTRAS[i % 5]] = 'lots'; if (i === 4) o.place = 'desert'; all.push(sum(G(o).data)); }
if (process.argv[2] === 'print') { console.log(all.join(' ')); process.exit(0); }
const want = SUMS.split(' '), bad = all.filter((s, i) => s !== want[i]).length; console.log((all.length - bad) + ' of ' + all.length + ' tracks as they were'); process.exit(bad ? 1 : 0);
