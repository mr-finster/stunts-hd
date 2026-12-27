// Reads a performance log (stunts/perflog.js: the performance box on, then Shift and its key, or its speed test) and says what ran, what
// it cost, and where the motion went wrong.
//   node stunts/tools/perflog.mjs <stunts-perf-....json> [how many of the worst moments, default 12]
import fs from 'node:fs';
const L = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), top = +(process.argv[3] || 12), I = Object.fromEntries(L.cols.map((c, i) => [c, i]));
const q = (a, p) => { a = a.filter(x => x != null && x === x).sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : NaN; }, f = (x, d = 1) => x == null || x !== x ? '-' : x.toFixed(d), line = (n, a, d) => console.log('  ' + n.padEnd(34) + ['median ' + f(q(a, .5), d), '95% ' + f(q(a, .95), d), '99% ' + f(q(a, .99), d), 'worst ' + f(q(a, 1), d)].join('   '));
const mean = a => { a = a.filter(x => x != null && x === x); return a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN; }, say = v => v === true ? 'on' : v === false ? 'off' : v == null ? '(none)' : v === '' ? 'nothing' : String(v), light = v => v === 'original' ? 'off' : say(v), of = k => k === 'hour' ? 'ray tracing' : k, is = (k, v) => k === 'hour' ? light(v) : say(v), many = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
console.log(`${L.game}, version ${L.version}, address ${L.address || '(none)'}, ${L.app ? 'the app' : 'browser'}\n${L.browser}\n${L.gpu}, ${L.cores} cores, antialiasing ${L.samples}`);
// (the screen's rate: the middle gap of the last refreshes (refreshMs itself was too short in the logs up to 26 December 2026)
const gaps = L.rows.slice(-120).map((r, i, l) => i ? r[0] - l[i - 1][0] : 0).filter(x => x > 2 && x < L.refreshMs * 1.3), refresh = gaps.length ? q(gaps, .5) : L.refreshMs;
console.log(`screen ${L.screen.join('x')} at ${L.pixelRatio}, window ${L.window.join('x')}${L.fullscreen ? ' fullscreen' : ''}, refresh ${f(1000 / refresh, 0)} Hz; 3D ${L.picture.join('x')} (${f(L.picture[0] * L.picture[1] / 1e6)} Mpx, scale ${f(L.res.k, 2)}), overlay ${L.display.join('x')}`);
// the chip's times: in the logs of version 2 as [until its answer came, part, ms, part, ms ...], before that { part: ms, wait }
const chipOf = g => { if (!g) return null; if (!Array.isArray(g)) { const { wait, lost, ...of } = g; return { wait, of }; } const of = {}; for (let i = 1; i < g.length; i += 2) of[L.parts[g[i]]] = g[i + 1]; return { wait: g[0], of }; };
const t0 = L.rows.length ? L.rows[0][0] : 0, at = t => f((t - t0) / 1000, 1) + ' s';

// ---- what was chosen, what ran, and what changed
if (!L.now) console.log('effects ' + JSON.stringify(L.effects));
else {
  const list = o => Object.entries(o).filter(([k]) => k !== 'notAsChosen').map(([k, v]) => of(k) + ' ' + is(k, v)).join(', ');
  const same = JSON.stringify(L.start) === JSON.stringify(L.now);
  console.log('\nsettings, as chosen: ' + list(L.now.chosen) + '\nsettings, as they ran: ' + list(L.now.running)); if (L.now.running.notAsChosen) console.log('not as chosen: ' + L.now.running.notAsChosen);
  if (L.race) console.log('saved from a menu; in the race before it, as chosen: ' + list(L.race.chosen) + '\n  as they ran: ' + list(L.race.running) + (L.race.running.notAsChosen ? '\n  not as chosen: ' + L.race.running.notAsChosen : ''));
  if (L.sound) console.log('sound: ' + list(L.sound)); if (L.shadowMaps) console.log('shadow maps, dots across: ' + list(L.shadowMaps));
  if (!same) console.log('(these are as the log ended; ' + (L.start.running.state === 'menu' ? 'it began in a menu' : 'at its start, what differed: ' + (Object.keys(L.start.running).filter(k => L.start.running[k] !== L.now.running[k] && k !== 'notAsChosen').map(k => of(k) + ' ' + is(k, L.start.running[k])).join(', ') || 'nothing that ran')) + ')');
  // (one that comes and goes, as the camera, told once with how often; a race begun or left changes all of them at once: said as that)
  const ch = L.changes.filter(c => c[3] !== null && c[4] !== null && c[2] !== 'size' && c[2] !== 'notAsChosen'), times = {}; for (const c of ch) times[c[2]] = (times[c[2]] || 0) + 1;
  console.log(`\nchanges during the log: ${ch.length || 'none'}`); const told = {};
  for (const c of ch) { told[c[2]] = (told[c[2]] || 0) + 1; if (told[c[2]] <= 6) console.log(`  ${at(c[0]).padStart(8)}  ${of(c[2])}${c[1] === 'chosen' ? ' (chosen)' : ''}: ${is(c[2], c[3])} > ${is(c[2], c[4])}${told[c[2]] === 6 && times[c[2]] > 6 ? `   (and ${times[c[2]] - 6} times more)` : ''}`); }
}

// ---- the speed test: each setting by itself
if (L.speed) {
  const S = L.speed, chip = /^graphics/.test(S.clock), sg = x => x == null ? '-' : (x > 0 ? '+' : '') + x.toFixed(2);
  console.log(`\nSPEED TEST, one still view (${S.still.camera}, ${S.still.size}, ray tracing ${light(S.still.hour)}, ${S.still.weather}): ${many(S.rounds, 'full round')}${S.short ? ' and a part (cut short: too slow here to go on)' : ''}, ${S.pictures} pictures, ${S.seconds} s`);
  console.log(`  ${chip ? 'the graphics chip, parts added up' : S.clock}: ${f(S.chip, 2)} ms a picture (at the start ${f(S.drift[0], 2)}, at the end ${f(S.drift[1], 2)}); the page: ${f(S.page, 2)} ms`);
  const row = x => '  ' + (x.name || x.set).padEnd(24) + (x.kind === 'switch' ? x.now ? 'on' : 'off' : '').padEnd(5) + (sg(x.chip) + ' ms').padStart(10) + ('+-' + f(x.off, 2)).padStart(8) + (x.share == null ? '-' : (x.share * 100).toFixed(0) + '%').padStart(7) + '  ' + x.sure.padEnd(19) + (sg(x.page) + ' ms').padStart(9) + '  ' + x.pageSure + (x.note ? '   (' + x.note + ')' : '') + (x.ran && x.set === 'weather' && x.ran.hour !== S.still.hour ? `   (with ${x.ran.hour})` : '');
  const by = (a, b) => (b.chip ?? -1e9) - (a.chip ?? -1e9), head = w => console.log('\n  ' + w.padEnd(29) + (chip ? 'chip' : 'to finish').padStart(10) + 'give'.padStart(8) + 'share'.padStart(7) + '  how sure             page  how sure');
  const sw = S.table.filter(x => x.kind === 'switch').sort(by), one = S.table.filter(x => x.kind !== 'switch').sort(by);
  if (sw.length) { head('what each costs while on, now'); for (const x of sw) console.log(row(x)); }
  if (one.length) { head('in place of what is now'); for (const x of one) console.log(row(x)); }
  if (S.parts) console.log('\n  the picture as it was, by its parts: ' + Object.entries(S.parts).map(([k, v]) => k + ' ' + v.toFixed(2)).join('; '));
  if (S.not.length) { const w = {}; for (const [k, y] of S.not) (w[y] = w[y] || []).push(k); console.log('  not tried: ' + Object.entries(w).map(([y, k]) => k.join(', ') + ' (' + y + ')').join('; ')); }
  console.log('  (a chip with little to do slows itself down, so on a fast one a small cost can read a little large)');
}

const race = L.rows.filter(r => r[I.drew] === 2), secs = L.rows.length ? (L.rows.at(-1)[0] - t0) / 1000 : 0;
if (race.length < 10) { console.log(`\n${f(secs, 0)} s logged, but no race in it`); process.exit(0); }
// (what was meant to be drawn: each refresh, or on a fast screen every other, on purpose (main.js resTick): the log says when that changed. The first
// logs don't: there a refresh passed over between two pictures says it)
const every = L.start ? [[-1e9, L.start.running.everyRefresh], ...L.changes.filter(c => c[2] === 'everyRefresh' && c[4] !== null).map(c => [c[0], c[4]])] : null; let ei = 0; const passed = new Set(); { let n = 0; for (const r of L.rows) { if (r[I.drew] === 2) { if (n) passed.add(r); n = 0; } else if (r[I.drew] === 0) n++; } }
const meant = r => { if (refresh >= 10) return refresh; while (every && ei + 1 < every.length && every[ei + 1][0] <= r[0] + 1) ei++; const all = every ? every[ei][1] : null; return (all == null ? passed.has(r) : !all) ? 2 * refresh : refresh; };
// consecutive race pictures: real time against the view's clock and the camera
const P = []; for (let i = 1; i < race.length; i++) { const a = race[i - 1], b = race[i], dt = b[0] - a[0]; if (dt > 1500) continue; const c = chipOf(L.graphics[b[I.fid]]), gs = c ? Object.values(c.of) : [], g = c ? c.of : {}, cut = 'scene, land and track' in g || 'sky, itself' in g;
  P.push({ t: b[0], dt, want: meant(b), dc: b[I.clock] - a[I.clock], move: Math.hypot(b[I.x] - a[I.x], b[I.y] - a[I.y], b[I.z] - a[I.z]), turn: Math.abs(b[I.yaw] - a[I.yaw]), js: b[I.js], view: b[I.view], start: b[I.start], gpu: gs.length ? gs.reduce((s, x) => s + x, 0) : null, g, cut, wait: c ? c.wait : null, ease: b[I.ease], late: b[I.late], sh: b[I.turn], calls: b[I.calls], tris: b[I.tris], heap: b[I.heap], dheap: b[I.heap] - a[I.heap], arr: b[I.arrived], px: b[I.px], display: b[I.display], rest: b[I.rest], bits: b[I.bits] }); }
// (the race paused: the view stands still for a long while and nothing is drawn; not choppiness, left out)
{ let i = 0, cut = 0; while (i < P.length) { let j = i; while (j < P.length && P[j].dc < 0.1) j++; if (j - i > 15) { cut += j - i; P.splice(i, Math.min(j + 1, P.length) - i); } else i = Math.max(j, i + 1); } if (cut) console.log(`\n(${cut} pictures of a paused race left out)`); }
if (P.length < 10) { console.log(`\n${f(secs, 0)} s logged, hardly any driving in it`); process.exit(0); }
const half = P.filter(p => p.want > refresh * 1.5).length, late = P.filter(p => p.dt > p.want * 1.4), stuck = P.filter(p => p.dc < 0.1), un = P.filter(p => Math.abs(p.dc - p.dt) > 4);
console.log(`\nTHE DRIVE: ${f(secs, 0)} s logged, ${P.length} race pictures: one every ${f(mean(P.map(p => p.dt)))} ms (${f(1000 / mean(P.map(p => p.dt)), 0)} a second)${half ? `; ${f(100 * half / P.length, 0)}% of them meant for every other refresh` : ''}`);
console.log(`  late pictures ${late.length} (${f(100 * late.length / P.length)}%), motion stood still in ${stuck.length} (${f(100 * stuck.length / P.length)}%), moved unevenly in ${un.length} (${f(100 * un.length / P.length)}%)`);
console.log('\nmilliseconds a picture'); line('between pictures', P.map(p => p.dt)); line("the view's clock moved on", P.map(p => p.dc)); line('page, all its work', P.map(p => p.js)); line('  of it the 3D view', P.map(p => p.view));
if (I.display != null) { line('  of it the race display', P.map(p => p.display)); line("the page's other scripts", P.map(p => p.rest)); } line('page started late by', P.map(p => p.start));
if (I.bits != null && P.some(p => p.bits)) line('bits of fire, smoke, dust flying', P.map(p => p.bits), 0);
// (each shadow map, mirror picture and so on under its own name; those not drawn in each picture: how often, and what they cost when drawn)
const cats = [...new Set(P.flatMap(p => p.cut ? [] : Object.keys(p.g)))], W = P.filter(p => p.gpu != null && !p.cut), cost = c => W.reduce((s, p) => s + (p.g[c] || 0), 0) / (W.length || 1);
if (cats.length) {
  line('graphics chip, parts added up', W.map(p => p.gpu)); console.log('      (they overlap on some chips: that can be far more than a picture took of it; the time between pictures says whether it kept up)');
  for (const c of cats.sort((a, b) => cost(b) - cost(a))) { const a = W.map(p => p.g[c]).filter(x => x != null); line('  ' + c, a); if (a.length < W.length * 0.98) console.log(`      (in ${f(100 * a.length / W.length, 0)}% of the pictures: ${f(cost(c), 2)} ms spread over all)`); }
  line('  until its answer came', P.map(p => p.wait));
  const X = P.filter(p => p.cut); if (X.length) { const k = [...new Set(X.flatMap(p => Object.keys(p.g)))].filter(c => /^(scene|sky),/.test(c)), av = c => X.reduce((s, p) => s + (p.g[c] || 0), 0) / X.length; console.log(`  the scene and the sky taken apart (${X.length} pictures; a little dearer so): ` + k.sort((a, b) => av(b) - av(a)).map(c => c + ' ' + av(c).toFixed(2)).join('; ')); }
} else console.log('  (no graphics chip times in this browser)');
// (which shadow maps, by the parts' own names: with an hour chosen the far one is drawn once a track, and a turn says nothing. The first logs had one name for them all: by the turn)
const named = P.some(p => Object.keys(p.g).some(c => /^shadows, /.test(c))), maps = p => named ? ('shadows, far' in p.g || 'shadows, whole track' in p.g ? 'shadows, near' in p.g ? 2 : 0 : 'shadows, near' in p.g ? 1 : 3) : p.sh;
for (const s of [0, 1, 2]) { const a = P.filter(p => maps(p) === s && p.gpu != null); if (a.length > 5) line(`  with ${['the far', 'the near', 'both'][s]} shadow map drawn`, a.map(p => p.gpu)); }
line('draws a picture', P.map(p => p.calls), 0);
// (the page's time by what took it, second by second: only the seconds with driving in them)
if (L.page && L.page.length) { const on = L.page.filter(s => P.some(p => p.t >= s[0] && p.t < s[0] + 1000)), n = on.reduce((s, x) => s + x[1], 0) || 1, A = {}; for (const s of on) for (const [k, [ms, w]] of Object.entries(s[2])) { const a = A[k] = A[k] || [0, 0]; a[0] += ms; a[1] = Math.max(a[1], w); }
  console.log("the page's time by part, ms a picture on average (the worst one)"); for (const [k, a] of Object.entries(A).sort((x, y) => y[1][0] - x[1][0]).slice(0, 24)) console.log('  ' + k.padEnd(34) + f(a[0] / n, 2).padStart(7) + `  (${f(a[1])})`); }

// ---- the drive by what ran: pictures with one thing and with the other, within this one drive
if (L.now) {
  const skip = new Set(['state', 'size', 'sharpness', 'notAsChosen', 'scenery', 'pieces', 'waterSquares']), keys = new Set(L.changes.filter(c => c[1] === 'running' && !skip.has(c[2])).map(c => c[2])), s = { ...L.start.running }; let i = 0; const got = {};
  const water = p => Object.keys(p.g).filter(k => /^mirror/.test(k)).map(k => k.slice(8)).join(' and ') || 'none', put = (k, v, p) => { const a = got[k] = got[k] || {}; (a[v] = a[v] || []).push(p); };
  for (const p of P) { while (i < L.changes.length && L.changes[i][0] <= p.t + 40) { const c = L.changes[i++]; if (c[1] === 'running') s[c[2]] = c[4]; } for (const k of keys) if (s[k] != null) put(of(k), is(k, s[k]), p); if (p.gpu != null) put('mirror picture', water(p), p); }
  const out = Object.entries(got).map(([k, a]) => [k, Object.entries(a).filter(x => x[1].length >= 30)]).filter(x => x[1].length > 1);
  if (out.length) { console.log('\nthe drive split by what ran (averages, ms a picture, the parts of the chip added up; other things may have differed too: the speed test compares like with like)');
    for (const [k, a] of out) for (const [v, p] of a.sort((x, y) => mean(y[1].map(p => p.gpu ?? p.js)) - mean(x[1].map(p => p.gpu ?? p.js)))) console.log(`  ${(k + ' ' + v).padEnd(34)} chip ${f(mean(p.map(x => x.gpu)), 2).padStart(6)}   page ${f(mean(p.map(x => x.js)), 2).padStart(6)}   late ${f(100 * p.filter(x => x.dt > x.want * 1.4).length / p.length).padStart(5)}%   ${p.length} pictures`); }
}
console.log('');
const gf = []; let lg = null; for (const r of race) { if (r[I.gf] !== lg?.[0]) { if (lg && r[I.gf] - lg[0] === 1) gf.push(r[I.arrived] - lg[1]); lg = [r[I.gf], r[I.arrived]]; } } line("the game's own frames, apart", gf);
const sl = L.rows.at(-1)[I.slept] - L.rows[0][I.slept]; if (sl > 0) console.log(`  the game's worker slept ${f(sl / 10 / (secs * 10), 0)}% of the time`);
const ch = L.events.filter(e => e[1] === 'size'); console.log(`\npicture size changed ${ch.length} times${ch.length ? ': ' + ch.slice(-8).map(e => f((e[0] - t0) / 1000, 1) + 's ' + e[2]).join(', ') : ''}`);
const cnt = {}; for (const e of L.events) cnt[e[1]] = (cnt[e[1]] || 0) + 1; console.log('other events: ' + (Object.entries(cnt).filter(e => e[0] !== 'size').map(e => e.join(' x')).join(', ') || 'none'));
console.log(`\nthe ${top} worst moments (s into the log)`);
const Ev = L.events.concat((L.changes || []).filter(c => c[2] !== 'size' && c[2] !== 'notAsChosen' && c[3] !== null && c[4] !== null).map(c => [c[0], of(c[2]), is(c[2], c[3]) + ' > ' + is(c[2], c[4])]));
for (const p of [...P].sort((a, b) => Math.max(b.dt - b.want, Math.abs(b.dc - b.dt)) - Math.max(a.dt - a.want, Math.abs(a.dc - a.dt))).slice(0, top)) { const e = Ev.filter(e => e[0] > p.t - p.dt - 60 && e[0] < p.t + 40).map(e => e[1] + (e[2] !== '' ? ' ' + e[2] : ''));
  console.log(`  ${f((p.t - t0) / 1000, 2).padStart(6)}  after ${f(p.dt)} ms, clock +${f(p.dc)}; page ${f(p.js)}, chip ${f(p.gpu)}, started ${f(p.start)} late, memory ${p.dheap > 0 ? '+' : ''}${f(p.dheap)} MB${e.length ? '; ' + e.join('; ') : ''}`); }
