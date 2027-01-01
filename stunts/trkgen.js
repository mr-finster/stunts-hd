// Random tracks: StuntsTrackGen(options) -> { data (a .TRK's 1802 bytes), options, words } ; the same options, the same track.
//   seed: text or a number; size: short | medium | long | huge; level: easy | medium | hard;
//   vibe: classic | stunts | speed | rally | winter | city
//   jumps, loops (corkscrews with them), pipes (tunnels with them), hills, lakes: auto (as the style has them) | none | some | lots; place: auto | desert | tropics | alpine | city | country
//   Back come also: length (squares of road), words (how many of each thing), route (the road's squares in driving order, from the start), tight (how many tight corners follow close on another)
// A closed loop of squares is drawn first (a rectangle, pushed out and in piece by piece, over itself at right angles too), then its
// corners and straights are turned into the game's pieces, then hills, lakes and scenery go where they fit. The rules are
// those of the game's own check (track_setup): a side joins a side of the same kind (ground, raised, banked, pipe, boulevard), a jump
// over one empty square, off a raised end with a run-up.
// Squares as in the file: x to the right, y down, from 0 to 29 (the ground's rows are stored the other way up). A piece two high or wide has its byte
// in its lower left square; its others hold FF (right of it), FE (above) and FD (above right).
// (changed so that a seed makes another track: the codes out there would too. tools/trkgen.test.js tells; the code's R1 in trkrnd.js goes up then)
'use strict';
(function (root) {
  const N = 30, U = 0, R = 1, D = 2, L = 3, DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
  const SIZES = { short: [36, 56], medium: [70, 100], long: [125, 165], huge: [200, 260] };
  // what a straight is made of, by weight, the ground of its plain road, sky, share of raised and banked corners, scenery
  const VIBES = {
    classic: { wild: 0.55, straight: 0.6, sky: [0, 1, 2, 3, 4], ground: [8, 1, 1], jump: 3, loop: 2, cork: 1, spiral: 1, pipe: 2, tunnel: 2, slalom: 1, blvd: 1, bridge: 3, plain: 4, bank: .25, high: .1, tight: .4, hill: 2, lake: 2 },
    stunts: { wild: 0.9, straight: 0.85, sky: [0, 1, 4], ground: [1, 0, 0], jump: 8, loop: 6, cork: 5, spiral: 3, pipe: 3, tunnel: 0, slalom: 1, blvd: 0, bridge: 3, plain: 2, bank: .35, high: .2, tight: .25, hill: 1, lake: 1 },
    speed: { wild: 0.15, straight: 0.8, sky: [0, 0, 0, 4], ground: [1, 0, 0], jump: 1, loop: 0, cork: 0, spiral: 0, pipe: 0, tunnel: 3, slalom: 0, blvd: 3, bridge: 3, plain: 9, bank: .7, high: .1, tight: 0, hill: 1, lake: 2 },
    rally: { wild: 0.5, straight: 0.25, sky: [0, 4, 1], ground: [.6, 9, 0], jump: 4, loop: 0, cork: 0, spiral: 0, pipe: 0, tunnel: 1, slalom: 0, blvd: 0, bridge: 1, plain: 9, bank: 0, high: 0, tight: .6, hill: 4, lake: 2 },
    winter: { wild: 0.35, straight: 0.4, sky: [2], ground: [2, 0, 6], jump: 2, loop: .35, cork: 0, spiral: 0, pipe: 1, tunnel: 3, slalom: 0, blvd: 0, bridge: 2, plain: 8, bank: .1, high: 0, tight: .35, hill: 4, lake: 1 },
    city: { wild: 0.2, straight: 0.5, near: .6, sky: [3], ground: [1, 0, 0], jump: 1, loop: 0, cork: 0, spiral: 1, pipe: 1, tunnel: 4, slalom: 1, blvd: 6, bridge: 6, plain: 4, bank: .1, high: .5, tight: .6, hill: 0, lake: 1 },
  };
  const LEVELS = { easy: { wild: .45, tight: .15, run: 4, rough: 0, ice: .7 }, medium: { wild: 1, tight: 1, run: 3, rough: .25, ice: 1 }, hard: { wild: 1.7, tight: 1.6, run: 3, rough: .6, ice: 1.4 } };
  // by the way driven (up, right, down, left): a slope up, as a road ramp, a bridge's and a solid one; into a pipe; into a boulevard; the start on each ground; a spiral up, its spare squares on the right of the way driven or on the left
  const RAMP = [0x27, 0x24, 0x26, 0x25], BRIDGE = [0x3b, 0x38, 0x3a, 0x39], SOLID = [0x62, 0x5f, 0x61, 0x60], PIPE = [0x47, 0x49, 0x46, 0x48], BLVD = [0x71, 0x70, 0x6f, 0x72];
  const START = [[0xb3, 0xb4, 1, 0xb5], [0x87, 0x88, 0x86, 0x89], [0x94, 0x95, 0x93, 0x96]], SPIN = [[0x7b, 0x7c, 0x79, 0x7a], [0x77, 0x78, 0x75, 0x76]];
  // onto a bank: by the side that faces it and that side's kind (2, 3)
  const BANK = [{ 2: 0x2a, 3: 0x2e }, { 2: 0x29, 3: 0x2d }, { 2: 0x2c, 3: 0x28 }, { 2: 0x2f, 3: 0x2b }];
  // a corner by the two sides it joins: 0 up and right, 1 up and left, 2 down and right, 3 down and left; a banked one's kinds by side
  const CORNER = (a, b) => (a === U || b === U ? 0 : 2) + (a === L || b === L ? 1 : 0), KIND = [{ [R]: 2, [U]: 3 }, { [U]: 2, [L]: 2 }, { [D]: 3, [R]: 3 }, { [L]: 3, [D]: 2 }];

  // (squares of asphalt before a jump, out of a wide corner and out of a tight one, and out of either on dirt or ice: up to 96 miles an hour the car falls short of the far side, from 98 to 112 it may, from 114 on it hardly ever does)
  const JUMP = [7, 9], JUMP_SOFT = [9, 10];

  function rng(text) {   // (a text to a number, FNV-1a, then mulberry32)
    let h = 0x811c9dc5; for (const c of String(text)) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
    let s = h >>> 0; const r = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    r.int = (a, b) => a + Math.floor(r() * (b - a + 1)); r.of = l => l[Math.floor(r() * l.length)];
    r.by = w => { let t = 0; for (const [, v] of w) t += v; let x = r() * t; for (const [k, v] of w) if ((x -= v) < 0) return k; return w[0][0]; };
    return r;
  }
  const at = (x, y) => y * N + x, inside = (x, y, m = 1) => x >= m && y >= m && x < N - m && y < N - m;

  // ---- the loop: its squares in order; one crossed at right angles is there twice ----
  function loop(r, want, cross, straight) {
    const keepLong = Math.max(straight, .75); let w = r.int(5, Math.min(18, 4 + (want[0] >> 3))), h = r.int(5, Math.min(18, 4 + (want[0] >> 3))); if (r() < keepLong) { const l = r.int(15, 18); if (r() < .5) w = l; else h = l; if (want[0] < 60) if (w === l) h = 5; else w = 5; }
    let x0 = r.int(2, N - 3 - w), y0 = r.int(2, N - 3 - h), p = [];
    for (let i = 0; i < w; i++) p.push([x0 + i, y0]); for (let i = 0; i < h; i++) p.push([x0 + w, y0 + i]);
    for (let i = 0; i < w; i++) p.push([x0 + w - i, y0 + h]); for (let i = 0; i < h; i++) p.push([x0, y0 + h - i]); const bare = p.length;
    const way = (i, n = p.length) => { const a = p[(i + n) % n], b = p[(i + 1) % n]; return b[0] > a[0] ? R : b[0] < a[0] ? L : b[1] > a[1] ? D : U; };
    // (first, second: which square of the loop lies there, and which crosses it, else -1; made anew only when the loop changes. now: the squares of this try)
    const first = new Int16Array(900), second = new Int16Array(900), now = new Int32Array(900); let crossed = 0, stamp = 0;
    const lay = () => { first.fill(-1); second.fill(-1); p.forEach((c, i) => { const z = at(c[0], c[1]); if (first[z] < 0) first[z] = i; else second[z] = i; }); }; lay();
    for (let tries = 0; p.length < want[1] && tries < 1500; tries++) {
      if (p.length >= want[0] && p.length > bare && r() < .02) break;
      const n = p.length, i = r.int(0, n - 1), d = way(i); let m = 1; while (m < 24 && way(i + m) === d) m++; let whole = m; while (whole < 28 && way(i + m - 1 - whole + n) === d) whole++;
      if (m < 5) continue;
      // (long straights are what stunts need: a short stretch only now and then)
      const len = r() < straight ? r.int(Math.min(m - 1, r() < .6 ? 13 : 7), m - 1) : r.int(4, m - 1), side = (d + (r() < .5 ? 1 : 3)) % 4, k = r() < straight ? r.int(6, 13) : r.int(4, 9); if (n + 2 * k > want[1] + 8) continue;
      if (whole > 11 && whole < 20 && whole - len < 14 && r() < keepLong) continue;   // (a long one is not cut up)
      // (the stretch from i to i + len goes k squares to that side. rel: a square of the rest, counted from i + len on; -1 where nothing is, or what goes)
      const a = p[i], b = p[(i + len) % n], rest = n - len, rel = z => { if (first[z] < 0) return -1; for (const q of [first[z], second[z]]) if (q >= 0) { const e = (q - i - len + 2 * n) % n; if (e < rest) return e; } return -1; };
      const add = []; for (let j = 1; j <= k; j++) add.push([a[0] + DX[side] * j, a[1] + DY[side] * j]);
      const top = add[k - 1]; if (!inside(top[0], top[1])) continue; for (let j = 1; j <= len; j++) add.push([top[0] + DX[d] * j, top[1] + DY[d] * j]);
      for (let j = k - 1; j >= 1; j--) add.push([b[0] + DX[side] * j, b[1] + DY[side] * j]);
      const A = at(a[0], a[1]), N1 = add.length; let ok = true, over = 0; stamp++; for (const c of add) if (inside(c[0], c[1])) now[at(c[0], c[1])] = stamp; else { ok = false; break; }
      const keep = e => p[(i + len + e) % n], hits = j => { const c = add[j]; if (!c) return false; const z = at(c[0], c[1]); return z === A || rel(z) >= 0; };
      for (let j = 0; ok && j < N1; j++) {
        const [x, y] = add[j], z0 = at(x, y), hit = z0 === A ? -2 : rel(z0);
        if (hit !== -1) {   // (over another stretch: only where both are straight, two squares to each side)
          const turn = j < 2 || j > N1 - 3 || Math.abs(j - (k - 1)) < 3 || Math.abs(j - (k - 1 + len)) < 3; if (!cross || hit < 3 || hit > rest - 4 || turn) { ok = false; break; }
          const s = (j < k - 1 || j > k - 1 + len) ? side & 1 : d & 1; for (let t = -2; t <= 2 && ok; t++) { const c = keep(hit + t); if (second[at(c[0], c[1])] >= 0 || c[s ? 0 : 1] !== keep(hit)[s ? 0 : 1]) ok = false; }
          if (ok) over++; continue;
        }
        // (else a square's room to every other stretch)
        if (hits(j - 1) || hits(j + 1)) continue;
        for (let u = -1; ok && u <= 1; u++) for (let v = -1; v <= 1; v++) { const z = at(x + u, y + v); if (now[z] === stamp) continue; const o = z === A ? -2 : rel(z); if (o === -1 || o === -2 || (u && v) && (j < 2 || j > N1 - 3) || o < 2 && j > N1 - 3 || o > rest - 3 && j < 2) continue; ok = false; break; }
      }
      if (!ok || crossed + over > cross) continue;
      const q = [a, ...add]; for (let e = 0; e < rest; e++) q.push(keep(e)); p = q; crossed += over; lay();
    }
    return p.length >= want[0] && p.length > bare ? p : null;   // (a bare rectangle is no track)
  }

  const PLACES = ['desert', 'tropics', 'alpine', 'city', 'country'], EXTRAS = ['jumps', 'loops', 'pipes', 'hills', 'lakes'], AMOUNT = ['auto', 'none', 'some', 'lots'];
  // (what was asked for beyond the style: a thing left out, there, or often)
  function mixed(o) {
    const V = Object.assign({}, VIBES[o.vibe]), way = (k, names, few) => { if (o[k] !== 'auto') for (const n of names) V[n] = o[k] === 'none' ? 0 : o[k] === 'some' ? Math.max(V[n], few) : Math.max(V[n] * 2.5, few * 3); };
    way('jumps', ['jump'], 4); way('loops', ['loop', 'cork', 'spiral'], 2); way('pipes', ['pipe', 'tunnel'], 2); way('hills', ['hill'], 2); way('lakes', ['lake'], 2);
    if (o.jumps === 'lots' || o.loops === 'lots') { V.wild = Math.max(V.wild, .9); V.straight = Math.max(V.straight, .8); } else if (o.jumps === 'some' || o.loops === 'some') V.wild = Math.max(V.wild, .6);
    if (o.place !== 'auto') V.sky = [PLACES.indexOf(o.place)]; return V;
  }
  // (of a few tracks made, the best: what was asked for is there, more than one kind of thing to drive, few tight corners on each other's heels)
  function worth(t, o) {
    const q = t.words, w = { ...q, corkscrews: q.corkscrews + q.spirals }, have = { jumps: w.jumps, loops: w.loops + w.corkscrews, pipes: w.pipes + w.tunnels }, V = VIBES[o.vibe]; let s = 0;
    for (const k of ['jumps', 'loops', 'pipes']) { const n = { none: 0, some: 1, lots: { short: 2, medium: 3, long: 4, huge: 5 }[o.size] }[o[k]]; if (n) s -= 6 * Math.max(0, n - have[k]); }
    if (o.jumps === 'auto' && V.jump >= 3 && !w.jumps) s -= 3; if (o.loops === 'auto' && V.loop >= 5 && !have.loops) s -= 3;
    if (o.jumps === 'auto') s += Math.min(w.jumps, { short: 1, medium: 2, long: 2, huge: 3 }[o.size]) * Math.min(2, V.jump * .5);
    s += Math.min(w.jumps + have.loops + have.pipes - w.tunnels, t.length / 25) * V.wild;
    // (the stunts' own style: one big thing after the other, and a loop among them. The rest likes a short look at what is to come: something big a few squares past the line, and no ice or tight bend on the way there)
    if (o.vibe === 'stunts') { s += Math.min(w.jumps * 1.3 + have.loops, t.length / 11) * .9; if (!w.loops && o.loops !== 'none') s -= 4; if (w.jumps < 2 && o.jumps === 'auto' && o.size !== 'short') s -= 2; }
    if (t.show >= 3 && t.show <= 9) s += 2.5; if (t.rough) s -= 1.5;
    return s + Math.min(5, ['jumps', 'loops', 'corkscrews', 'pipes', 'banks', 'bridges', 'tunnels', 'crossings'].filter(k => w[k]).length) * .8 - t.tight * 1.5;
  }

  function make(o, r) {
    const V = mixed(o), K = LEVELS[o.level], want = SIZES[o.size], p = loop(r, want, o.size === 'short' ? 1 : o.size === 'medium' ? 2 : 4, V.straight); if (!p) return null;
    const n = p.length, el = new Uint8Array(900), land = new Uint8Array(900), seen = new Map(), plain = new Set(), bends = new Set(), span = new Set(), P = i => p[(i + 4 * n) % n], W = i => { const a = P(i), b = P(i + 1); return b[0] > a[0] ? R : b[0] < a[0] ? L : b[1] > a[1] ? D : U; };
    p.forEach((c, i) => { const z = at(c[0], c[1]); seen.set(z, (seen.get(z) || []).concat(i)); });
    const taken = z => seen.has(z) || el[z], words = { jumps: 0, loops: 0, corkscrews: 0, pipes: 0, banks: 0, bridges: 0, tunnels: 0, crossings: 0, spirals: 0, slaloms: 0, boulevards: 0, chicanes: 0 };   // (how many of each: for the box to show)
    // what each square of the way is: null still to do
    const did = new Array(n).fill(null), I = i => (i + 4 * n) % n, set = (i, v) => { const c = P(i); el[at(c[0], c[1])] = v; did[I(i)] = v; }, lock = i => { did[I(i)] = -1; };
    const big = (x, y, v) => { el[at(x, y)] = v; el[at(x + 1, y)] = 0xFF; el[at(x, y - 1)] = 0xFE; el[at(x + 1, y - 1)] = 0xFD; };   // (x, y: its lower left square)
    const two = (i, tall, wide) => { const a = P(i), b = P(i + 1), x = Math.min(a[0], b[0]), y = Math.max(a[1], b[1]); if (a[0] === b[0]) { el[at(x, y)] = tall; el[at(x, y - 1)] = 0xFE; } else { el[at(x, y)] = wide; el[at(x + 1, y)] = 0xFF; } lock(i); lock(i + 1); };
    const cross = i => seen.get(at(P(i)[0], P(i)[1])).length > 1, turnAt = i => W(i - 1) !== W(i);

    // the ground of the plain road, in stretches of it
    const g = [], ground = V.ground.map((v, i) => i === 2 ? v * K.ice : v), len = () => r.int(8, 22); for (let i = 0; i < n;) { const s = r.by([[0, ground[0]], [1, ground[1]], [2, ground[2]]]); for (let j = len(); j > 0 && i < n; j--) g[i++] = s; }

    // corners: two that undo each other side by side, wide, banked, raised, tight
    const turns = []; for (let i = 0; i < n; i++) if (turnAt(i)) turns.push(i);
    const bend = i => { const a = (W(i - 1) + 2) % 4, b = W(i); return { a, b, c: CORNER(a, b) }; };
    let tight = 0; const wide = i => { const c = P(i), q = bend(i), nx = c[0] + DX[q.a] + DX[q.b], ny = c[1] + DY[q.a] + DY[q.b]; return !turnAt(i - 1) && !turnAt(i + 1) && !cross(i - 1) && !cross(i + 1) && did[I(i - 1)] === null && did[I(i + 1)] === null && !taken(at(nx, ny)); };
    const wideAt = (i, v) => { const c = P(i), q = bend(i); big(c[0] - (q.c & 1), c[1] + (q.c > 1 ? 1 : 0), v + q.c); lock(i - 1); lock(i); lock(i + 1); };
    const free = i => !turnAt(i) && !cross(i) && did[I(i)] === null;
    // (which way it is driven; out onto a long straight the corner is a wide one: fast enough for a jump)
    r.flip = r() < .5; const ahead = i => { const q = r.flip ? -1 : 1; let m = 1; while (m < 20 && !turnAt(i + m * q) && !cross(i + m * q)) m++; return m > JUMP[0] + 6 && V.jump > 0; };
    for (const i of turns) if (did[i] === null) {
      if (turnAt(i + 1) && did[I(i + 1)] === null && W(i - 1) === W(i + 1)) {   // (a lane to the side: the S)
        const a = P(i), b = P(i + 1), x = Math.min(a[0], b[0]), d = W(i - 1), before = P(i), up = d === U || d === D, step = W(i);
        // (two squares by two: this turn's two squares and the two after them; the way on starts one further)
        const c2 = P(i + 2), q2 = [a[0] + DX[d], a[1] + DY[d]]; if (free(i + 2) && !taken(at(q2[0], q2[1])) && !turnAt(i + 2)) {
          const y = Math.max(a[1], c2[1]), xx = Math.min(a[0], c2[0]); let v; if (up) { const downRight = (d === D) === (step === R); v = downRight ? 0x3c : 0x3e; } else { const rightDown = (d === R) === (step === D); v = rightDown ? 0x3d : 0x3f; }
          big(xx, y, v); words.chicanes++; for (let j = i; j < i + 3; j++) { lock(j); bends.add(at(...P(j))); } continue;
        }
      }
      if (wide(i) && (r() >= V.tight * K.tight || ahead(i))) {
        const q = bend(i), room = free(i - 2) && free(i + 2) && I(i - 2) !== I(i + 2);
        if (room && r() < V.bank) { const k = KIND[q.c]; wideAt(i, 0x34); set(i - 2, BANK[(q.a + 2) % 4][k[q.a]]); set(i + 2, BANK[(q.b + 2) % 4][k[q.b]]); words.banks++; continue; }
        if (room && free(i - 3) && free(i + 3) && I(i - 3) !== I(i + 3) && r() < V.high) { const u = j => set(j, 0x63 + (W(j) & 1)); wideAt(i, 0x69); u(i - 2); u(i + 2); set(i - 3, SOLID[W(i - 3)]); set(i + 3, SOLID[(W(i + 2) + 2) % 4]); words.bridges++; continue; }   // (a raised square between ramp and corner: the car leaves the ground off the ramp's top)
        wideAt(i, 0x0a + 10 * g[i]); for (let j = i - 1; j < i + 2; j++) bends.add(at(...P(j))); continue;
      }
      set(i, 6 + 10 * g[i] + bend(i).c); { const k = turns.indexOf(i), a = turns[(k + 1) % turns.length]; const b = ((a - i) + n) % n; if (b < 5) tight += b < 3 ? 2 : 1; }
    }
    // where it crosses itself: over on a bridge, else a crossroads
    for (const [z, l] of seen) if (l.length > 1) {
      words.crossings++; let done = false;
      if (l.some(i => did[i] !== null)) return null;
      for (const i of r() < .5 ? l : [l[1], l[0]]) if (r() < .8 && free(i - 1) && free(i + 1)) { const d = W(i), t = r() < .5 ? BRIDGE : RAMP; el[z] = d & 1 ? 0x66 : 0x65; set(i - 1, t[d]); set(i + 1, t[(d + 2) % 4]); words.bridges++; done = true; break; }
      if (!done) el[z] = [0x4a, 0x7d, 0x8a][g[l[0]]]; for (const i of l) lock(i);
    }

    // the start: in the shortest free stretch that holds it (the longer ones are for the stunts), plain road before and behind
    const runs = () => { const out = []; let s = 0; while (s < n && free(s)) s++; if (s === n) return out; for (let k = 0; k < n;) { const i = s + k; if (free(i)) { let m = 1; while (free(i + m) && m < n) m++; out.push([I(i), m]); k += m; } else k++; } return out; };
    const road = i => { const c = P(i); set(i, (W(i) & 1 ? 5 : 4) + 10 * g[I(i)]); plain.add(at(c[0], c[1])); };
    { const l = runs().filter(a => a[1] > 5).sort((a, b) => a[1] - b[1])[0]; if (!l) return null; const k = l[0] + Math.min(l[1] - 4, 1 + (l[1] > 8 ? r.int(0, l[1] - 8) : 0)); 
      const d = W(k); set(k, START[g[I(k)]][r.flip ? (d + 2) % 4 : d]); road(k - 1); road(k + 1); if (free(k + 2)) road(k + 2); if (r.flip && free(k - 2)) road(k - 2); r.start = P(k); }

    // the straights: feature after feature, with a run-up before what needs speed
    const back = r.flip, F = back ? -1 : 1;
    for (const [s0, m] of runs()) {
      let i = 0; const s = j => back ? s0 + m - 1 - j : s0 + j, d = back ? (W(s0) + 2) % 4 : W(s0), left = () => m - i, go = (k = 1) => { for (; k > 0 && i < m; k--) road(s(i++)); };
      const kinds = Object.fromEntries(['jump', 'loop', 'cork', 'spiral', 'pipe', 'tunnel', 'slalom', 'blvd', 'bridge', 'plain'].map(k => [k, V[k]])); for (const k of ['jump', 'loop', 'cork', 'spiral', 'slalom']) kinds[k] *= K.wild; kinds.plain /= K.wild;
      const pair = (j, a, b) => two(back ? s(j + 1) : s(j), a, b), v = !(d & 1); let last = '';
      const before = back ? s0 + m : s0 - 1, slow = did[I(before)] !== -1 || turnAt(before), soft = g[I(before - F)] > 0, need = (soft ? JUMP_SOFT : JUMP)[+slow], hop = () => Math.max(['pipe', 'slalom', 'spiral'].includes(last) ? 8 : i ? 4 : 0, need - i), clear = turnAt(before) && did[I(before)] !== -1 ? soft ? 2 : 1 : 0, out = () => Math.max(0, clear - i);
      while (left() > 0) {
        const fit = { jump: hop() + 5, loop: K.run + 3, cork: K.run + 3, spiral: K.run + 6, pipe: Math.max(1, out()) + 3, tunnel: out() + 2, slalom: 5, blvd: 4, bridge: 5, plain: 1 }, fits = Object.entries(kinds).filter(([k, w]) => w > 0 && fit[k] <= left() && (k !== last || k === 'plain')).concat([['plain', .01]]),
          wild = fits.filter(([k]) => ['jump', 'loop', 'cork', 'spiral'].includes(k)), hops = wild.filter(([k]) => k === 'jump' && (words.jumps < { short: 1, medium: 1, long: 2, huge: 3 }[o.size] || o.jumps === 'lots')), k = r.by(wild.length && r() < V.wild * K.wild ? hops.length ? hops : wild : fits);   // (what needs a long run comes first where there is one: the short things would use it up)
        last = k;
        if (k === 'plain') go(r.int(1, 4));
        else if (k === 'jump') { go(hop()); for (let q = 1; q <= need && q <= i; q++) { const c = P(s(i - q)), z = at(c[0], c[1]); if (!plain.has(z)) break; plain.delete(z); el[z] = v ? 4 : 5; } const t = r.of([RAMP, SOLID, BRIDGE]); set(s(i++), t[d]); { const c = P(s(i)); span.add(at(c[0], c[1])); lock(s(i++)); } set(s(i++), t[(d + 2) % 4]); go(2); words.jumps++; }
        else if (k === 'loop') { go(K.run); pair(i, 0x40, 0x41); i += 2; go(1); words.loops++; }
        else if (k === 'cork') { go(K.run); pair(i, 0x55, 0x56); i += 2; go(1); words.corkscrews++; }
        else if (k === 'spiral') {   // (up a corkscrew two squares by two, and down again)
          const a = P(s(i + K.run)), b = P(s(i + K.run + 1)); let hand = r() < .5 ? 0 : 1, ok = false;
          for (let t = 0; t < 2 && !ok; t++, hand ^= 1) { const e = (d + (hand ? 3 : 1)) % 4, z = [a, b].map(c => [c[0] + DX[e], c[1] + DY[e]]); if (z.every(c => inside(c[0], c[1], 0) && !taken(at(c[0], c[1])))) { ok = true; go(K.run); const all = [a, b, ...z]; big(Math.min(...all.map(c => c[0])), Math.max(...all.map(c => c[1])), SPIN[hand][d]); lock(s(i++)); lock(s(i++)); break; } }
          if (!ok) { go(1); continue; }
          for (let q = r.int(0, Math.min(3, left() - 3)); q > 0; q--) set(s(i++), v ? 0x22 : 0x23); set(s(i++), RAMP[(d + 2) % 4]); go(2); words.spirals++;
        }
        else if (k === 'pipe') { go(Math.max(1, out())); const q = r.int(1, Math.min(4, left() - 2)); set(s(i++), PIPE[d]); for (let j = 0; j < q; j++) set(s(i++), (j && j < q - 1 && r() < K.rough ? 0x53 : 0x44) + (v ? 0 : 1)); set(s(i++), PIPE[(d + 2) % 4]); words.pipes++; }
        else if (k === 'tunnel') { go(out()); for (let q = r.int(2, Math.min(5, left())); q > 0; q--) set(s(i++), v ? 0x42 : 0x43); words.tunnels++; if (left()) go(1); }
        else if (k === 'slalom') { go(3); set(s(i++), v ? 0x73 : 0x74); go(1); words.slaloms++; }
        else if (k === 'blvd') { const q = r.int(2, Math.min(8, left() - 2)); set(s(i++), BLVD[d]); for (let j = 0; j < q; j++) set(s(i++), v ? 0x6d : 0x6e); set(s(i++), BLVD[(d + 2) % 4]); words.boulevards++; }
        else if (k === 'bridge') { const q = r.int(1, Math.min(6, left() - 4)), t = r.of([RAMP, BRIDGE, SOLID]), mid = t === SOLID ? 0x63 : t === BRIDGE ? 0x67 : 0x22; set(s(i++), t[d]); for (let j = 0; j < q; j++) { const c = P(s(i)); if (mid === 0x67) span.add(at(c[0], c[1])); set(s(i++), mid + (v ? 0 : 1)); } set(s(i++), t[(d + 2) % 4]); words.bridges++; go(2); }
      }
    }

    // (show: how many squares after the start the first big thing stands, a loop, a ramp, a tunnel, a pipe, a bank; rough: ice or a tight corner before that)
    let show = 99, rough = false; { const k = p.indexOf(r.start), BIG = e => e >= 0x24 && e <= 0x27 || e >= 0x34 && e <= 0x3b || e === 0x40 || e === 0x41 || e >= 0x42 && e <= 0x49 || e === 0x55 || e === 0x56 || e >= 0x5f && e <= 0x62 || e >= 0x69 && e <= 0x6c || e >= 0x75 && e <= 0x7c;
      for (let j = 1; j < 14; j++) { const c = P(k + (r.flip ? -j : j)), z = at(c[0], c[1]); let e = el[z]; if (e === 0xFF) e = el[z - 1]; else if (e === 0xFE) e = el[z + N]; else if (e === 0xFD) e = el[z + N - 1]; if (BIG(e)) { show = j; break; } if (e >= 0x18 && e <= 0x21 || e >= 6 && e <= 9 || e >= 0x10 && e <= 0x13) rough = true; } }
    // (the land last, and only for the track that is taken: it is the slow part)
    const finish = () => {
    // ---- the ground: hills with a flat top (the road goes up and down their sides on plain straights alone), lakes (away from the road, or under a bridge or a jump)
    // (a car at speed leaves the ground at a hill's edge: straight road on the square after it, then a plain corner at most, no tunnel's mouth)
    const eased = z => { const [a, b] = [1, 2].map(q => { const c = P(seen.get(z)[0] + q * F); return at(c[0], c[1]); }); return [4, 5, 14, 15, 24, 25].includes(el[a]) && (el[b] < 0x34 || bends.has(b)); };
    let hills = 0, lakes = 0, bareHills = 0; const flat = z => land[z] === 0, used = z => el[z] !== 0 || seen.has(z);
    for (let t = 0, got = 0; t < 1600 && got < (V.hill && V.hill + (o.size === 'huge' || o.size === 'long' ? 2 : 0)); t++) {
      // (one rectangle, or two run together: the outline of a hill, not of a box)
      const w = r.int(4, 12), h = r.int(4, 12), x0 = r.int(0, N - w), y0 = r.int(0, N - h), up = new Set(), lay = (x1, y1, w1, h1) => { for (let y = y1; y < y1 + h1; y++) for (let x = x1; x < x1 + w1; x++) if (x >= 0 && y >= 0 && x < N && y < N) up.add(at(x, y)); }; lay(x0, y0, w, h);
      if (r() < .75) { const w2 = r.int(4, 9), h2 = r.int(4, 9); lay(x0 + r.int(1 - w2 + 3, w - 4), y0 + r.int(1 - h2 + 3, h - 4), w2, h2); }
      const isUp = (x, y) => x >= 0 && y >= 0 && x < N && y < N && up.has(at(x, y)), top = (x, y) => { for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if (!isUp(x + u, y + v)) return false; return true; }, kinds = new Map(); let ok = true, roads = 0;
      for (const z of up) {   // (what each square is, by which beside it are the hill's top: 6 the top, 7 to 10 its sides, 11 to 14 the corners out, 15 to 18 the corners in)
        const x = z % N, y = Math.floor(z / N); if (!flat(z)) { ok = false; break; }
        let k = 0; if (top(x, y)) k = 6; else { const a = top(x, y - 1), b = top(x, y + 1), c = top(x - 1, y), d = top(x + 1, y); if (a && b || c && d) k = 0; else if (c && b) k = 15; else if (c && a) k = 16; else if (d && a) k = 17; else if (d && b) k = 18; else if (b) k = 7; else if (a) k = 9; else if (d) k = 10; else if (c) k = 8;
          else { const q = [[1, 1, 14], [-1, 1, 11], [-1, -1, 12], [1, -1, 13]].filter(([u, v]) => top(x + u, y + v)); if (q.length === 1) k = q[0][2]; } }
        if (!k) { ok = false; break; } kinds.set(z, k); if (k === 6 || !used(z)) continue;
        if (k > 10 || !plain.has(z) || !(k === 7 || k === 9 ? [4, 14, 24] : [5, 15, 25]).includes(el[z]) || !eased(z)) { ok = false; break; } roads++;
      }
      if (!ok || !roads && (t < 1000 || bareHills >= (o.hills === 'lots' ? 3 : 1) || r() < .8)) continue; got++; hills++; if (!roads) bareHills++;
      for (const [z, k] of kinds) land[z] = k;
    }
    { const wet = new Set(), can = (x, y) => { const z = at(x, y); return x >= 0 && y >= 0 && x < N && y < N && flat(z) && (!used(z) || span.has(z)); };
      for (let t = 0, got = 0; t < 200 && got < V.lake; t++) {
        const s = span.size && r() < .5 ? r.of([...span]) : at(r.int(0, N - 1), r.int(0, N - 1)), x = s % N, y = Math.floor(s / N); if (!can(x, y)) continue;
        const w = r.int(2, 5) + .5, h = r.int(2, 4) + .5, my = []; for (let v = Math.ceil(y - h); v <= y + h; v++) for (let u = Math.ceil(x - w); u <= x + w; u++) if (((u - x) / w) ** 2 + ((v - y) / h) ** 2 < 1 && can(u, v)) my.push(at(u, v));
        // (only what hangs together with the square it starts from)
        const all = new Set(my), q = [s], out = new Set(q); while (q.length) { const z = q.pop(), a = z % N; for (const e of [z - N, z + N, a ? z - 1 : -1, a < N - 1 ? z + 1 : -1]) if (all.has(e) && !out.has(e)) { out.add(e); q.push(e); } }
        for (let again = true; again;) { again = false; for (const z of out) if (!span.has(z)) { const a = z % N, has = (e, ok = true) => ok && out.has(e), v = has(z - N) || has(z + N), u = has(z - 1, a > 0) || has(z + 1, a < N - 1); if (!v || !u) { out.delete(z); again = true; } } }   // (no spit of water one square wide)
        if (out.size < 6) continue; for (const z of out) wet.add(z); got++; lakes++;
      }
      const W4 = (x, y) => x < 0 || y < 0 || x >= N || y >= N || wet.has(at(x, y));
      for (const z of wet) { const x = z % N, y = Math.floor(z / N), u = W4(x, y - 1), q = W4(x + 1, y), b = W4(x, y + 1), l = W4(x - 1, y); land[z] = span.has(z) ? 1 : !u && !l && b && q ? 4 : !u && !q && b && l ? 5 : !b && !q && u && l ? 2 : !b && !l && u && q ? 3 : 1; }
    }
    for (let z = 0; z < 900; z++) if (land[z] === 1 && !used(z) && r() < .06) el[z] = 0xab + r.int(0, 3);   // (a boat)
    // ---- scenery beside the road: palms, cactuses, trees, courts, houses and what else the game has, as suits the sky
    const sky = r.of(V.sky), turned = b => () => b + r.int(0, 3), palm = 0x97, cactus = 0x98, pine = 0x99;
    const gas = turned(0x9b), barn = turned(0x9f), office = turned(0xa3), mill = turned(0xa7), diner = turned(0xaf), court = () => 0x9a;
    const THINGS = [[[() => cactus, 7], [gas, 1], [diner, 1]], [[() => palm, 8], [court, 1], [diner, 1]], [[() => pine, 9], [barn, 1], [mill, .5]], [[office, 8], [gas, 1], [diner, 1.5], [court, 1], [() => pine, 2]], [[() => pine, 6], [barn, 2], [mill, 1], [gas, .5]]][sky];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const z = at(x, y); if (used(z) || land[z] !== 0 && land[z] !== 6) continue; let near = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if (x + u >= 0 && x + u < N && y + v >= 0 && y + v < N && seen.has(at(x + u, y + v))) near++; const beside = V.near && [[0, 1], [0, -1], [1, 0], [-1, 0]].some(([u, v]) => x + u >= 0 && x + u < N && y + v >= 0 && y + v < N && seen.has(at(x + u, y + v))); if (r() < (beside ? V.near : near ? .16 : V.near ? .04 : .07)) el[z] = r.by(THINGS)(); }

    const data = new Uint8Array(1802); data.set(el, 0); data[900] = sky; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) data[901 + (N - 1 - y) * N + x] = land[at(x, y)];
    const k0 = p.indexOf(r.start), route = p.map((_, i) => p[(k0 + (r.flip ? n - i : i)) % n]);
    return { data, length: n, words, hills, lakes, tight, show, rough, route };
    };
    return { length: n, words, tight, show, rough, finish };
  }

  root.StuntsTrackGen = function (o = {}) {
    const q = { seed: o.seed == null ? 1 : o.seed, size: SIZES[o.size] ? o.size : 'medium', level: LEVELS[o.level] ? o.level : 'medium', vibe: VIBES[o.vibe] ? o.vibe : 'classic', place: PLACES.includes(o.place) ? o.place : 'auto' }; for (const k of EXTRAS) q[k] = AMOUNT.includes(o[k]) ? o[k] : 'auto';
    const more = ['jumps', 'loops', 'pipes'].some(k => q[k] === 'some' || q[k] === 'lots'), want = q.size === 'huge' ? 10 : more || q.vibe === 'stunts' ? 48 : 30, all = [];
    for (let i = 0; i < 400 && all.length < want; i++) { const t = make(q, rng([q.seed, q.size, q.level, q.vibe, i].join('/'))); if (t) all.push([worth(t, q), i, t]); }
    // (the best of them, with its land; where hills or lakes were asked for and it has no room for them, the next best that has)
    all.sort((a, b) => b[0] - a[0] || a[1] - b[1]); const need = k => q[k] === 'some' ? 1 : q[k] === 'lots' ? 3 : 0; let best = null, short = 99;
    for (const [, , t] of all.slice(0, 5)) { const f = t.finish(), miss = Math.max(0, need('hills') - f.hills) + Math.max(0, need('lakes') - f.lakes); if (miss < short) { short = miss; best = Object.assign(f, { options: q }); } if (!miss) break; }
    return best;
  };
  Object.assign(root.StuntsTrackGen, { SIZES: Object.keys(SIZES), LEVELS: Object.keys(LEVELS), VIBES: Object.keys(VIBES), PLACES, EXTRAS, AMOUNT });
})(typeof self !== 'undefined' ? self : globalThis);
