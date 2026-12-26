// Reads a performance log (stunts/perflog.js: the performance box on, then Shift and its key) and says where the motion went wrong.
//   node stunts/tools/perflog.mjs <stunts-perf-....json> [how many of the worst moments, default 12]
import fs from 'node:fs';
const L = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), top = +(process.argv[3] || 12), I = Object.fromEntries(L.cols.map((c, i) => [c, i]));
const q = (a, p) => { a = a.filter(x => x != null).sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : NaN; }, f = (x, d = 1) => x == null || x !== x ? '-' : x.toFixed(d), line = (n, a, d) => console.log('  ' + n.padEnd(34) + ['median ' + f(q(a, .5), d), '95% ' + f(q(a, .95), d), '99% ' + f(q(a, .99), d), 'worst ' + f(q(a, 1), d)].join('   '));
console.log(`${L.game}, version ${L.version}, address ${L.address || '(none)'}, ${L.app ? 'the app' : 'browser'}\n${L.browser}\n${L.gpu}, ${L.cores} cores, antialiasing ${L.samples}`);
console.log(`screen ${L.screen.join('x')} at ${L.pixelRatio}, window ${L.window.join('x')}${L.fullscreen ? ' fullscreen' : ''}, refresh ${f(1000 / L.refreshMs, 0)} Hz; 3D ${L.picture.join('x')} (${f(L.picture[0] * L.picture[1] / 1e6)} Mpx, scale ${f(L.res.k, 2)}), overlay ${L.display.join('x')}\neffects ${JSON.stringify(L.effects)}`);
const race = L.rows.filter(r => r[I.drew] === 2), secs = (L.rows.at(-1)[0] - L.rows[0][0]) / 1000;
if (race.length < 10) { console.log(`\n${f(secs, 0)} s logged, but no race in it`); process.exit(0); }
// consecutive race pictures: real time against the view's clock and the camera
const P = []; for (let i = 1; i < race.length; i++) { const a = race[i - 1], b = race[i], dt = b[0] - a[0]; if (dt > 1500) continue; const g = L.graphics[b[I.fid]] || {}, gs = Object.entries(g).filter(x => x[0] !== 'wait');
  P.push({ t: b[0], dt, dc: b[I.clock] - a[I.clock], move: Math.hypot(b[I.x] - a[I.x], b[I.y] - a[I.y], b[I.z] - a[I.z]), turn: Math.abs(b[I.yaw] - a[I.yaw]), js: b[I.js], view: b[I.view], start: b[I.start], gpu: gs.length ? gs.reduce((s, x) => s + x[1], 0) : null, g, wait: g.wait, ease: b[I.ease], late: b[I.late], sh: b[I.turn], calls: b[I.calls], tris: b[I.tris], heap: b[I.heap], dheap: b[I.heap] - a[I.heap], arr: b[I.arrived], px: b[I.px] }); }
// (the race paused: the view stands still for a long while and nothing is drawn; not choppiness, left out)
{ let i = 0, cut = 0; while (i < P.length) { let j = i; while (j < P.length && P[j].dc < 0.1) j++; if (j - i > 15) { cut += j - i; P.splice(i, Math.min(j + 1, P.length) - i); } else i = Math.max(j, i + 1); } if (cut) console.log(`\n(${cut} pictures of a paused race left out)`); }
const want = q(P.map(p => p.dt), .5), late = P.filter(p => p.dt > want * 1.4), stuck = P.filter(p => p.dc < 0.1), un = P.filter(p => Math.abs(p.dc - p.dt) > 4);
console.log(`\n${f(secs, 0)} s logged, ${P.length} race pictures: one every ${f(want)} ms (${f(1000 / want, 0)} a second)`);
console.log(`  late pictures ${late.length} (${f(100 * late.length / P.length)}%), motion stood still in ${stuck.length} (${f(100 * stuck.length / P.length)}%), moved unevenly in ${un.length} (${f(100 * un.length / P.length)}%)`);
console.log('\nmilliseconds a picture'); line('between pictures', P.map(p => p.dt)); line("the view's clock moved on", P.map(p => p.dc)); line('page, all its work', P.map(p => p.js)); line('  of it the 3D view', P.map(p => p.view)); line('page started late by', P.map(p => p.start));
const cats = [...new Set(P.flatMap(p => Object.keys(p.g)))].filter(c => c !== 'wait'); if (cats.length) { line('graphics chip, all', P.map(p => p.gpu)); for (const c of cats) line('  ' + c, P.map(p => p.g[c])); line('  until its answer came', P.map(p => p.wait)); } else console.log('  (no graphics chip times in this browser)');
for (const s of [0, 1, 2]) { const a = P.filter(p => p.sh === s && p.gpu != null); if (a.length > 5) line(`  with ${['the far', 'the near', 'both'][s]} shadow map drawn`, a.map(p => p.gpu)); }
line('draws a picture', P.map(p => p.calls), 0);
const gf = []; let lg = null; for (const r of race) { if (r[I.gf] !== lg?.[0]) { if (lg && r[I.gf] - lg[0] === 1) gf.push(r[I.arrived] - lg[1]); lg = [r[I.gf], r[I.arrived]]; } } line("the game's own frames, apart", gf);
const sl = L.rows.at(-1)[I.slept] - L.rows[0][I.slept]; if (sl > 0) console.log(`  the game's worker slept ${f(sl / 10 / (secs * 10), 0)}% of the time`);
const ch = L.events.filter(e => e[1] === 'size'); console.log(`\npicture size changed ${ch.length} times${ch.length ? ': ' + ch.slice(-8).map(e => f((e[0] - L.rows[0][0]) / 1000, 1) + 's ' + e[2]).join(', ') : ''}`);
const cnt = {}; for (const e of L.events) cnt[e[1]] = (cnt[e[1]] || 0) + 1; console.log('other events: ' + (Object.entries(cnt).filter(e => e[0] !== 'size').map(e => e.join(' x')).join(', ') || 'none'));
console.log(`\nthe ${top} worst moments (s into the log)`);
for (const p of [...P].sort((a, b) => Math.max(b.dt - want, Math.abs(b.dc - b.dt)) - Math.max(a.dt - want, Math.abs(a.dc - a.dt))).slice(0, top)) { const e = L.events.filter(e => e[0] > p.t - p.dt - 60 && e[0] < p.t + 40).map(e => e[1] + (e[2] !== '' ? ' ' + e[2] : ''));
  console.log(`  ${f((p.t - L.rows[0][0]) / 1000, 2).padStart(6)}  after ${f(p.dt)} ms, clock +${f(p.dc)}; page ${f(p.js)}, chip ${f(p.gpu)}, started ${f(p.start)} late, memory ${p.dheap > 0 ? '+' : ''}${f(p.dheap)} MB${e.length ? '; ' + e.join('; ') : ''}`); }
