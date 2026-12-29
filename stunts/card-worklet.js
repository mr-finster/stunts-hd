// Our own sound card (the default; ?adlib or the Effects menu for the AdLib): plays the game's score as the game's
// sequencer walks it (scorefeed.js: every note with its instrument's name and velocity, the engines' revs, the skids and
// crashes) with instruments made here in code. No samples and no files: the drums and cymbals are worked out once, as the
// card starts; everything else is made as it sounds.
//  - BASS a saw through a closing filter with an FM pluck, strongest an octave above its note as the AdLib's is; LEAD a saw
//    with a quiet second one and a pulse beside it; HRN1 HRN2 (an octave above the score, as the AdLib plays them) the same
//    under a brass envelope; STRT (an octave above too) a plucked string; GUIT a plucked string into an overdriven amplifier;
//    KEYS an FM electric piano; the drums a body and a skin or metal each, mixed by how hard they are hit
//  - the engine: a motor's cycle of eight firings, unevenly loud, through the resonances of an exhaust, with the breath
//    of the intake on top. Its pitch and level are the game's own; the motor's tone depends on the revs alone, so the same
//    revs always sound the same (only the intake breathes a little more while they climb)
//  - then a chorus, an echo for the lead, a small room and a limiter that only catches peaks
// Shared buffer (written by scorefeed.js's CardRing): Int32 [0] the count of events; from byte 64 the state that lasts
// (24 channels' volume, bend, controllers 7 and 1, then two engines' channel, frequency); from byte 2048 a ring of RING
// events (time in ms since the epoch, kind, a, b).
// All of it in steps of 32 samples (0.67 ms), nothing allocated while it plays. Runs in Node too, for making WAVs.
'use strict';
const RING = 4096, B = 32, SR = sampleRate, TAU = 2 * Math.PI;
const [SONG, ON, OFF, CUT, VOL, CTL, BEND, ENG] = [0, 1, 2, 3, 4, 5, 6, 7];   // (the kinds, as scorefeed.js numbers them)
const [DRUM, BASS, LEAD, STRT, HRN1, HRN2, GUIT, KEYS, ENGI, SKID, SKI2, BUMP, SCRA, CRAS, STAR, PLAIN] = Array.from({ length: 16 }, (_, i) => i);
const GL = Math.max(1, Math.round(0.01 * SR / B)), midi = n => 440 * Math.pow(2, (n - 69) / 12), per = s => Math.exp(-B / (s * SR)), clamp = (x, a, b) => x < a ? a : x > b ? b : x;
// (a filter's corner kept under half the output's rate, beyond which it runs away: a headset with its microphone on runs at 16 kHz;
// and a delay's length, the next power of two that holds so many seconds, for sound cards at 192 kHz)
const TOP = 0.45 * SR, len2 = s => 1 << Math.ceil(Math.log2(s * SR + B + 2)), CHM = len2(0.0125) - 1, ECM = len2(0.376) - 1, DFM = len2(0.0098) - 1, RBM = len2(0.0342) - 1;
// a channel's volume, 0..127: in dB as on the AdLib (about 23 dB down at 64), so fades and distances sound as they did
const LOUD = Float64Array.from({ length: 128 }, (_, v) => v ? Math.pow(10, -(127 - v) * 0.37 / 20) : 0);
let seed = 1; const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed / 2147483648; };   // (-1..1, the same every time)

// ---- waves, worked out once: a sine, and saws with only the harmonics that fit under half the output's rate, a table
// each half octave (no aliasing), of which the pulses are made too
const N = 2048, SIN = new Float32Array(N + 1); for (let i = 0; i <= N; i++) SIN[i] = Math.sin(TAU * i / N);
const sn = p => { p -= Math.floor(p); const x = p * N, i = x | 0; return SIN[i] + (SIN[i + 1] - SIN[i]) * (x - i); };
const BANDS = 19, SAW0 = 25, saws = [];
const bandOf = f => clamp(Math.ceil(2 * Math.log2(f / SAW0)), 0, BANDS - 1) | 0;
for (let b = 0; b < BANDS; b++) { const H = Math.max(1, Math.min(900, Math.floor(0.45 * SR / (SAW0 * Math.pow(2, b / 2))))), t = new Float32Array(N + 1);
  for (let k = 1; k <= H; k++) { const w = k / (H + 1), a = 2 / (Math.PI * k) * (w > 0.7 ? Math.cos((w - 0.7) / 0.3 * Math.PI / 2) : 1); for (let i = 0, j = 0; i < N; i++, j = j + k & N - 1) t[i] += SIN[j] * a; }
  t[N] = t[0]; saws.push(t); }
// the motor's cycle (two turns of the crank): eight firings, evenly apart, but four go down one pipe and four down a longer,
// quieter one, and each pipe's own four come unevenly (3, 2, 1, 2 eighths apart, as in a crossplane V8). So most of what is
// heard lies below the firing rate, at one and a half and two and a half times the revs: a growl, about where the AdLib has
// its own, and no bare note. The second engine (the opponent's) a six, to be told apart
const pipes = (n, one, lag, quiet, even) => ({ at: even.map((x, i) => (i + (one.includes(i) ? 0 : lag) + x) / n), a: even.map((x, i) => (one.includes(i) ? 1 : quiet) * (1 + x * 3)) });
const CYC0 = 3, motors = [pipes(8, [0, 3, 5, 6], 0.42, 0.42, [0, .02, -.03, .02, 0, -.03, .03, -.01]), pipes(6, [0, 2, 4], 0.45, 0.5, [0, .03, -.05, 0, .06, -.03])].map(({ at, a }) => Array.from({ length: 14 }, (_, b) => {
    const H = Math.min(420, Math.floor(0.45 * SR / (CYC0 * Math.pow(2, b / 2)))), t = new Float32Array(N + 1), n = a.length;
    for (let k = 1; k <= H; k++) { let c = 0, s = 0; for (let j = 0; j < n; j++) { c += a[j] * Math.cos(TAU * k * at[j]); s += a[j] * Math.sin(TAU * k * at[j]); }
      const p = 1.7 / Math.pow(1 + Math.pow(k / 3.2, 2), 0.48) / n, th = 0.9 * Math.atan(k / n); c *= p; s *= p; const cs = Math.cos(th), si = Math.sin(th), C = c * cs - s * si, S = s * cs + c * si;
      for (let i = 0, j = 0; i < N; i++, j = j + k & N - 1) t[i] += C * SIN[j + N / 4 & N - 1] + S * SIN[j]; }
    t[N] = t[0]; return t; }));

// ---- the struck and broken things, worked out once at the start: each a pair of layers (dull and bright), mixed by velocity
const buf = s => new Float32Array(Math.ceil(s * SR));
// (a filter over a whole buffer: 'l' low pass, 'b' band pass, 'h' high pass)
function filt(x, fc, q, kind) { const g = Math.tan(Math.PI * Math.min(fc, 0.45 * SR) / SR), k = 1 / q, a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2; let c = 0, d = 0;
  for (let i = 0; i < x.length; i++) { const v3 = x[i] - d, v1 = a1 * c + a2 * v3, v2 = d + a2 * c + a3 * v3; c = 2 * v1 - c; d = 2 * v2 - d; x[i] = kind === 'l' ? v2 : kind === 'b' ? v1 * k : x[i] - k * v1 - v2; } return x; }
const noise = (s, env) => { const x = buf(s); for (let i = 0; i < x.length; i++) x[i] = rnd() * env(i / SR); return x; };
const add = (x, y, g = 1, at = 0) => { const o = Math.round(at * SR); for (let i = 0; i < y.length && i + o < x.length; i++) x[i + o] += y[i] * g; return x; };
const mode = (x, f, d, g, at = 0, ph = 0) => { if (f > 0.42 * SR) return x; const o = Math.round(at * SR), n = Math.min(x.length - o, Math.ceil(d * 7 * SR)), k = Math.exp(-1 / SR / d), c = Math.cos(TAU * f / SR) * k, s = Math.sin(TAU * f / SR) * k; let a = Math.cos(ph) * g, b = Math.sin(ph) * g;   // (a ringing note, turned round step by step)
  for (let i = 0; i < n; i++) { x[i + o] += b; const u = a * c - b * s; b = a * s + b * c; a = u; } return x; };
const sweep = (s, f, amp) => { const x = buf(s); let p = 0; for (let i = 0; i < x.length; i++) { p += f(i / SR) / SR; x[i] = Math.sin(TAU * p) * amp(i / SR); } return x; };
// (its loudest point at g, faded out over the last 8 ms: no buffer ends with a click)
const done = (x, g) => { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); const e = Math.round(0.008 * SR); for (let i = 0; i < x.length; i++) x[i] *= g / m * Math.min(1, (x.length - 1 - i) / e); return x; };
const E = Math.exp, soft = x => { for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i]); return x; };
const kit = {};
{ // the bass drum: a skin whose pitch falls to 50 Hz, and the beater
  kit[24] = { a: done(soft(sweep(0.42, t => 49 + 95 * E(-t / 0.022) + 260 * E(-t / 0.005), t => 1.5 * Math.min(1, t / 0.0008) * E(-t / 0.125))), 0.95),
    b: done(add(filt(noise(0.05, t => E(-t / 0.006)), 3200, 0.7, 'b'), mode(buf(0.05), 1650, 0.006, 0.5)), 0.4) };
  // the snare: two notes of the skin, the wires (and their crack)
  kit[26] = { a: done(add(add(soft(sweep(0.34, t => 183 + 70 * E(-t / 0.012), t => 1.3 * E(-t / 0.075))), mode(buf(0.34), 331, 0.05, 0.5)), filt(noise(0.34, t => E(-t / 0.085)), 2300, 0.6, 'b'), 1.1), 0.8),
    b: done(filt(noise(0.34, t => 0.8 * E(-t / 0.012) + 0.55 * E(-t / 0.1)), 3300, 0.8, 'h'), 0.62) };
  // four toms, low to high
  [[29, 78], [31, 94], [33, 116], [36, 146]].forEach(([n, f]) => { kit[n] = { a: done(add(soft(sweep(0.6, t => f * (1 + 0.55 * E(-t / 0.03)), t => 1.3 * Math.min(1, t / 0.001) * E(-t / 0.2))), mode(buf(0.6), f * 1.59, 0.09, 0.3)), 0.9), b: done(filt(noise(0.06, t => E(-t / 0.012)), 1900, 0.7, 'b'), 0.32) }; });
  // hats, crash and ride: metal, some dozens of notes in no key, the high ones the shorter, and a hiss
  const metal = (s, n, lo, hi, d, p, hiss, hd, hf, at = 0.0008) => { const x = buf(s); for (let i = 0; i < n; i++) { const u = (i + 0.5 + rnd() * 0.45) / n, f = lo * Math.pow(hi / lo, u); mode(x, f, d * Math.pow(lo / f, p) * (1 + rnd() * 0.3), 1 / Math.sqrt(n), 0, rnd() * Math.PI); } add(x, filt(noise(s, t => hiss * E(-t / hd)), hf, 0.7, 'h')); for (let i = 0; i < at * SR; i++) x[i] *= i / (at * SR); return x; };
  kit[30] = [0, 1, 2].map(() => ({ a: done(filt(metal(0.13, 34, 4200, 15000, 0.03, 0.4, 0.9, 0.017, 7000), 5200, 0.8, 'h'), 0.34), b: done(filt(noise(0.03, t => E(-t / 0.004)), 8500, 0.7, 'h'), 0.2) }));
  kit[32] = [{ a: done(filt(metal(0.62, 44, 3600, 15000, 0.16, 0.3, 0.8, 0.11, 6500), 4500, 0.8, 'h'), 0.36), b: done(filt(noise(0.05, t => E(-t / 0.008)), 8000, 0.7, 'h'), 0.2) }];
  kit[37] = [{ a: done(filt(metal(2.4, 110, 420, 14000, 1.1, 0.5, 1.1, 0.36, 3500, 0.002), 380, 0.7, 'h'), 0.6), b: done(filt(noise(0.7, t => E(-t / 0.13)), 6000, 0.7, 'h'), 0.34) }];
  { const x = metal(1.3, 60, 900, 13000, 0.4, 0.25, 0.4, 0.25, 6000); mode(x, 3130, 0.3, 0.42); mode(x, 4410, 0.22, 0.3); mode(x, 5870, 0.16, 0.3); mode(x, 1040, 0.2, 0.12);
    kit[39] = [{ a: done(filt(x, 700, 0.7, 'h'), 0.4), b: done(mode(filt(noise(0.04, t => E(-t / 0.004)), 5000, 0.7, 'h'), 5200, 0.01, 0.3), 0.22) }]; }
}
const shots = {};
{ // the car coming down: its weight on the springs, a smaller second time, the knock of the suspension and what is loose in it
  const x = sweep(0.62, t => 47 + 44 * E(-t / 0.035), t => Math.min(1, t / 0.0015) * E(-t / 0.1)); add(x, sweep(0.4, t => 52 + 20 * E(-t / 0.03), t => 0.42 * E(-t / 0.07)), 1, 0.13);
  for (const [f, d, g] of [[148, .05, .5], [263, .035, .4], [431, .026, .3], [702, .018, .2]]) { mode(x, f, d, g); mode(x, f * 1.03, d, g * 0.45, 0.13); }
  add(x, filt(noise(0.3, t => E(-t / 0.03)), 850, 0.8, 'b'), 1.1); add(x, filt(noise(0.35, t => (0.35 * E(-t / 0.09)) * (Math.sin(TAU * 31 * t) > 0.3 ? 1 : 0.15)), 2300, 1.2, 'b'), 0.8);
  shots[BUMP] = done(soft(x), 0.95);
  // metal along a wall: rough noise through the ring of a panel
  const s = noise(0.4, t => Math.min(1, t / 0.008) * (t < 0.2 ? 1 : E(-(t - 0.2) / 0.05)) * (0.55 + 0.45 * Math.sin(TAU * (83 * t + 60 * t * t)))), y = buf(0.4);
  for (const [f, q, g] of [[540, 6, .9], [890, 9, 1], [1430, 10, .9], [2210, 11, .7], [3370, 9, .45]]) add(y, filt(s.slice(), f, q, 'b'), g * q / 6); add(y, filt(s.slice(), 420, 0.7, 'l'), 1.2);
  shots[SCRA] = done(soft(y), 0.7);
  // the crash, three at once. Metal and glass: the blow, the body folding in bursts (thick at first, then thinning), its panels ringing, and bits falling
  const x3 = sweep(1.75, t => 38 + 62 * E(-t / 0.05), t => 0.85 * Math.min(1, t / 0.001) * E(-t / 0.14));
  for (let i = 0, t = 0; i < 17; i++) { const f = 260 * Math.pow(9, 0.5 + rnd() / 2), g = (1.5 * E(-t / 0.4)) * (0.75 + rnd() * 0.25), d = 0.02 + 0.03 * (1 + rnd()); add(x3, filt(noise(0.35, u => Math.min(1, u / 0.001) * E(-u / d)), f, 1.1, 'b'), g * 3.4, t);
    for (let j = 0; j < 4; j++) mode(x3, 170 * Math.pow(15, 0.5 + rnd() / 2), 0.05 + 0.07 * (1 + rnd()), g * 0.2, t); t += 0.022 + 0.05 * (1 + rnd()) * (0.5 + i / 9); }
  for (let i = 0; i < 46; i++) { const t = 0.06 + 0.95 * Math.pow(0.5 + rnd() / 2, 1.6); mode(x3, 3100 * Math.pow(3, 0.5 + rnd() / 2), 0.012 + 0.012 * (1 + rnd()), 0.3 * E(-t / 0.6), t); }
  add(x3, filt(noise(1.7, t => E(-t / 0.33)), 620, 0.6, 'l'), 1.3); add(x3, filt(noise(1.7, t => E(-t / 0.2)), 2600, 0.6, 'b'), 1.2);
  const was = seed, loud = Math.sqrt(SR / 48000); seed = 1990;   // (numbers of its own, the noise as strong at any rate)
  let x1, x2;
  {
    // a tank of petrol going up. The crack; the boom, its pitch falling, driven until its overtones carry it on small speakers
    // too, its upper half torn by noise so that it is no drum; the fire's roar, swelling after the blow and rolling, its brightness closing
    // from 5 kHz to 200 Hz as it dies; a rumble under it that lasts longest; and a few heavy pieces coming down, low and dull
    const c = noise(2.2, t => loud), roll = done(filt(noise(2.2, t => 1), 8, 0.7, 'l'), 1);
    for (let i = 0, x = 0, y = 0, z = 0, k = 0, l = 1 - E(-TAU * 95 / SR), g = 0, h = 0, p = 0, q = 0; i < c.length; i++) { const t = i / SR, r = roll[i] * Math.min(1, t / 0.15), end = Math.min(1, t / 0.002, (2.2 - t) / 0.5);
      if (i % B === 0) { const f = 200 + 4000 * E(-t / 0.16) + 1900 * E(-t / 0.62); k = 1 - E(-TAU * f / SR); g = (0.35 + 0.65 * Math.min(1, t / 0.05)) * E(-t / 0.5) * 150 / Math.sqrt(f); h = 7 * Math.min(1, t / 0.03) * E(-t / 0.7); q = (96 + 170 * E(-t / 0.08)) / SR; }
      x += (c[i] - x) * k; y += (x - y) * k; z += (y - z) * l; p += q;   // (two gentle filters, and a third for the rumble)
      c[i] = end * (y * g * (1 + 0.55 * r) + z * h * (1 + 0.5 * r) + (t < 0.9 ? 0.75 * E(-t / 0.15) * Math.tanh(2.5 * Math.sin(TAU * p + 22 * z)) : 0)); }
    add(c, soft(sweep(0.9, t => 46 + 95 * E(-t / 0.06) + 240 * E(-t / 0.01), t => 3 * Math.min(1, t / 0.0008) * E(-t / 0.15))), 0.7); add(c, filt(noise(0.06, t => loud * Math.min(1, t / 0.0004) * E(-t / 0.007)), 3800, 0.6, 'l'), 1.8);
    for (const [t, f, g] of [[0.54, 131, 0.5], [0.73, 187, 0.3], [1.0, 109, 0.24], [1.16, 163, 0.14], [1.52, 142, 0.07]]) { for (const [k, d, a] of [[1, 0.04, 1], [1.83, 0.03, 0.6], [2.71, 0.024, 0.4], [4.2, 0.012, 0.2]]) mode(c, f * k, d, g * a, t); add(c, filt(noise(0.12, u => loud * E(-u / 0.014)), 700, 0.7, 'l'), g * 1.6, t); }
    x1 = done(soft(c), 1);
  }
  {
    // the crash as the AdLib of 1990 makes it: a thud of 110 Hz, and 18 ms into it one note of 81 Hz shaken by noise so hard that it
    // bursts into a roar, fluttering 16 times a second and dying slowly (11 dB in 1.3 s) until the game cuts it. Here the shaking is slower
    // and eases off, so that the roar is deep where the AdLib's is a hiss; the blow stands out, a note an octave lower is under it, and it
    // closes by itself just before the cut
    const c = buf(1.29), w1 = filt(noise(1.29, t => loud), 420, 0.7, 'l'), w2 = filt(noise(1.29, t => loud), 1500, 0.7, 'l');
    for (let i = 0, p = 0; i < c.length; i++) { const t = i / SR, u = Math.max(0, t - 0.018), on = Math.min(1, u / 0.003), e = 0.75 * Math.min(1, t / 0.0015) * (E(-t / 1.02) + 0.7 * E(-t / 0.07)) * (1 + 0.17 * Math.sin(TAU * 16.2 * t)) * Math.min(1, (1.29 - t) / 0.2); p += (81 + 45 * E(-t / 0.03)) / SR;
      c[i] = e * (Math.sin(TAU * p + on * (20 + 24 * E(-u / 0.4)) * w1[i]) + on * 0.65 * Math.sin(TAU * p * 3 + (8 + 22 * E(-u / 0.35)) * w2[i]) + 1.1 * E(-t / 0.25) * Math.sin(TAU * p / 2)); }
    add(c, filt(noise(0.2, t => loud * Math.min(1, t / 0.0008) * E(-t / 0.018)), 1900, 0.6, 'l'), 1.8, 0.018); add(c, filt(noise(1.2, t => loud * E(-t / 0.5) * Math.min(1, (1.2 - t) / 0.2)), 4500, 0.6, 'l'), 0.25, 0.018);
    x2 = done(soft(c), 1);
  }
  shots[CRAS] = done(soft(add(add(add(buf(2.2), x1, 0.9), x2, 0.45), done(soft(x3), 1), 0.22)), 0.9);
  seed = was;
  // (the starter: the game loads one but, as far as was seen, never calls for it)
  const m = sweep(0.95, t => 88 + 14 * Math.sin(TAU * 7.5 * t), t => 0.5 * (0.6 + 0.4 * Math.sin(TAU * 7.5 * t)) * Math.min(1, t / 0.02, (0.95 - t) / 0.1)); add(m, filt(noise(0.95, t => 0.5 * Math.max(0, Math.sin(TAU * 7.5 * t)) * Math.min(1, t / 0.02, (0.95 - t) / 0.1)), 700, 1.2, 'b'));
  shots[STAR] = done(soft(m), 0.5);
}

// ---- how each instrument sits: level, place (-1 left .. 1 right; [even track, odd track] where two play together),
// what goes to the room, the chorus, the echo; attack, decay, sustain, release in seconds
const INS = []; const ins = (k, lev, pan, rev, cho, echo, a, d, s, r) => { INS[k] = { lev, pan, rev, cho, echo, a: B / (a * SR), d: per(d), s, r: per(r) }; };
ins(BASS, 0.6, [0, 0], 0.02, 0, 0, 0.0015, 0.5, 0.55, 0.045);
ins(LEAD, 0.46, [0, 0], 0.13, 0.25, 0.17, 0.004, 0.5, 0.75, 0.09);
ins(STRT, 0.33, [0.32, 0.32], 0.14, 0.4, 0, 0.0007, 9, 1, 0.07);
ins(HRN1, 0.25, [-0.36, -0.36], 0.2, 0.15, 0, 0.012, 0.35, 0.8, 0.1);
ins(HRN2, 0.25, [0.36, 0.36], 0.2, 0.15, 0, 0.012, 0.35, 0.8, 0.1);
ins(GUIT, 0.23, [-0.55, 0.55], 0.1, 0, 0, 0.0007, 9, 1, 0.04);
ins(KEYS, 0.22, [0, 0], 0.16, 0.7, 0.1, 0.0015, 1.1, 0.3, 0.14);
ins(SKID, 0.44, [0, 0], 0.05, 0, 0, 0.03, 1, 1, 0.03);
ins(SKI2, 0.2, [0, 0], 0.03, 0, 0, 0.03, 1, 1, 0.13);
ins(PLAIN, 0.25, [0, 0], 0.12, 0.3, 0, 0.006, 0.6, 0.6, 0.1);
// (the struck ones: level, place, room; how much the velocity counts)
const HIT = { 24: [0.5, 0, 0.03], 26: [0.8, 0, 0.13], 29: [0.5, 0.3, 0.15], 31: [0.5, 0.1, 0.15], 33: [0.5, -0.1, 0.15], 36: [0.5, -0.3, 0.15], 30: [0.38, 0.14, 0.04], 32: [0.4, 0.14, 0.06], 37: [0.5, -0.12, 0.14], 39: [0.5, -0.18, 0.08] };
const SHOT = { [BUMP]: 0.62, [SCRA]: 0.7, [CRAS]: 0.8, [STAR]: 0.4 };
const ENGLEV = 0.332, OUT = 0.416;   // (OUT: all of it, set to be as loud as the AdLib at the same volume)

// a cubic curve, x - x^3/3, level beyond 1, by the area under it: the overtones it adds beyond half the rate fold back far quieter
const area = x => { const a = x < 0 ? -x : x; return a > 1 ? a * 2 / 3 - 0.25 : a * a * (0.5 - a * a / 12); };
const bent = (x, y) => { const d = x - y; return d > 1e-5 || d < -1e-5 ? (area(x) - area(y)) / d : x > 1 ? 2 / 3 : x < -1 ? -2 / 3 : x - x * x * x / 3; };

// (T: a voice's 32 samples. Q: what a voice is told, pitch, velocity, age, level and its slope, and a filter's; in an array, as
// numbers with a fraction handed from one function to another would each be a new object, thousands a second)
const T = new Float64Array(B), Q = new Float64Array(9), KS = 4096;
// (that curve on all of T; Q[8]: the last sample of the step before)
const shape = () => { let y = Q[8]; for (let i = 0; i < B; i++) { const x = T[i]; T[i] = bent(x, y); y = x; } Q[8] = y; };
// (a voice's own numbers in an array, for the same reason: at each step they would be new ones)
const [VP, VQ, VW, VU, VC1, VD1, VC2, VD2, VC3, VD3, VX1, VY1, VAP, VLP, VE, VF, VV, VG, VKILL, VKD, VZ] = Array.from({ length: 21 }, (_, i) => i);
class Voice {
  constructor() { this.id = 0; this.ch = 0; this.k = 0; this.on = false; this.held = false; this.age = 0; this.st = 0; this.n = new Float64Array(21); this.pl = 0.5; this.pr = 0.5; this.pos = 0; this.len = 0; this.A = this.B = SIN; this.ga = this.gb = 0.1; this.rev = 0.1; this.str = new Float32Array(KS); }
}
const [EF, ET, ED, ESLOW, EON, EP, EZ, ELOAD, EX1, ELP] = Array.from({ length: 10 }, (_, i) => i);   // (an engine's)
const [MCHP, MECL, MECG, MLG, MREQ, MLOW, MVG] = Array.from({ length: 7 }, (_, i) => i);   // (the mixer's)

// (the numbers of a filter, for the engine's five)
const C = new Float64Array(20), co = (fc, q, o) => { const G = Math.tan(Math.PI * fc / SR), a1 = 1 / (1 + G * (G + q)); C[o] = a1; C[o + 1] = G * a1; C[o + 2] = G * G * a1; };

class Card extends AudioWorkletProcessor {
  constructor(o) {
    super();
    this.m = new Float64Array(7); this.offset = null; this.lat = 0.07; this.vol = 0.22; this.rd = 0; this.I = null;
    this.V = Array.from({ length: 48 }, () => new Voice()); this.stolen = 0;
    this.chv = new Float64Array(24).fill(127); this.c7 = new Float64Array(24).fill(127); this.c1 = new Float64Array(24); this.bend = new Float64Array(24); this.bn = new Float64Array(24); this.cg = new Float64Array(24).fill(1); this.cg1 = new Float64Array(24).fill(1); this.live = new Uint8Array(24);
    this.eng = [0, 1].map(h => { const e = { h, ch: -1, n: 0, i: 0, q: new Float64Array(10), J: new Float64Array(8).fill(1), s: new Float64Array(14) }; e.q[EZ] = 1234567 + h; return e; });
    this.dl = new Float64Array(B); this.dr = new Float64Array(B); this.sl = new Float64Array(B); this.sr = new Float64Array(B); this.cs = new Float64Array(B); this.es = new Float64Array(B);
    this.oL = new Float64Array(B); this.oR = new Float64Array(B); this.pL = new Float64Array(B); this.pR = new Float64Array(B); this.op = B; this.m[MREQ] = 1; this.m[MLG] = 1; this.m[MLOW] = 1; this.hp = new Float64Array(4);
    this.chb = new Float32Array(CHM + 1); this.chi = 0;
    this.ecb = new Float32Array(ECM + 1); this.eci = 0; this.ecn = Math.round(0.375 * SR); this.m[MECG] = 1; this.ecr = 0;
    // (the room: eight delays fed into one another; their lengths at 48 kHz, 13 to 34 ms, with few common divisors)
    this.RL = [631, 743, 857, 983, 1123, 1279, 1453, 1637].map(n => Math.round(n * SR / 48000)); this.RB = this.RL.map(() => new Float32Array(RBM + 1)); this.ri = 0; this.rs = new Float64Array(8); this.rh = new Float64Array(2); this.RG = Float64Array.from(this.RL, n => Math.pow(10, -3 * n / SR / 0.62));
    this.dfb = [0, 1, 2, 3].map(() => new Float32Array(DFM + 1)); this.dfn = [179, 193, 467, 443].map(n => Math.round(n * SR / 48000));
    this.port.onmessage = e => { const m = e.data; if (m.sab) this.attach(m.sab); else if (m.sab === null) this.I = null; if (m.offset != null) this.offset = m.offset; if (m.vol != null) this.vol = m.vol; };
    // (its cost measured, main.js: the last seconds played over, from the ring, for nobody to hear)
    const q = o.processorOptions; this.again = !!(q && q.back); if (this.again) { this.port.onmessage({ data: q }); const w = this.rd; while (this.rd > 0 && w - this.rd < RING - 256 && this.F[((this.rd - 1) % RING) * 4] > q.back) this.rd--; }
  }
  // from here on: what lasts taken as it stands (once the game has said anything), new events as they come
  attach(sab) {
    this.S = new Float64Array(sab, 64, 102); this.F = new Float64Array(sab, 2048, RING * 4); this.I = new Int32Array(sab, 0, 2);
    this.take();
  }
  take() {
    this.rd = Atomics.load(this.I, 0); for (let i = 0; i < this.V.length; i++) if (this.V[i].on) this.stop(this.V[i]);   // (their ends may have gone by unseen)
    if (this.rd > 0) for (let c = 0; c < 24; c++) { this.chv[c] = this.S[c]; this.bend[c] = this.S[24 + c]; this.c7[c] = this.S[48 + c]; this.c1[c] = this.S[72 + c]; }
    if (this.rd > 0) for (let i = 0; i < 2; i++) { const e = this.eng[i]; e.ch = this.S[96 + 3 * e.h]; e.q[EF] = e.q[ET] = this.S[97 + 3 * e.h]; e.n = 0; }
  }
  stop(v) { v.n[VKD] = B / (0.004 * SR); v.held = false; }   // (cut short: faded in 4 ms, no click)
  event(j, late) {
    const F = this.F, VS = this.V, k = F[j + 1], a = F[j + 2], b = F[j + 3];
    if (k === ENG) { const e = this.eng[a & 1]; e.ch = a;
      if (b > 0) { if (e.q[EF] <= 0 || e.q[ET] <= 0) { e.q[EF] = e.q[ET] = b; e.n = 0; e.q[ESLOW] = b; } else { e.q[ED] = (b - e.q[EF]) / GL; e.q[ET] = b; e.n = GL; } } else e.q[ET] = 0; }   // (GL steps: 10 ms, the time to the game's next value)
    else if (k === ON) { if (!late || (b >> 5 & 31) === SKID || (b >> 5 & 31) === SKI2) this.note(a, b & 31, b >> 5 & 31, b >> 10 & 127, b >> 17 & 127); }
    else if (k === OFF) { for (let i = 0; i < VS.length; i++) { const v = VS[i]; if (v.on && v.held && v.id === a && v.k !== SKID && v.k !== SKI2) v.held = false; } }
    else if (k === CUT) { for (let i = 0; i < VS.length; i++) { const v = VS[i]; if (v.on && v.ch >= a && v.ch <= b) { if (a === b && (v.k === SKI2 || v.k === CRAS && v.age > SR)) v.held = false; else this.stop(v); } } for (let i = 0; i < 2; i++) { const e = this.eng[i]; if (e.ch >= a && e.ch <= b) e.q[ET] = 0; }   // (a race's end stops its engines this way only)
      if (a === 0 && b > 5) this.ecr = Math.ceil(this.ecn / B) + 2; }
    else if (k === VOL) this.chv[a] = b;
    else if (k === BEND) this.bend[a] = b;
    else if (k === CTL) { const c = b >> 8, x = b & 255; if (c === 7) this.c7[a] = x; else if (c === 1) this.c1[a] = x; }   // (123, "all notes off", is sent on the leads with values like a volume's: a slip of the composer's, passed over as the AdLib does)
    else if (k === SONG && a < 4) { for (let c = 0; c < 16; c++) { this.bend[c] = this.bn[c] = 0; this.c7[c] = 127; this.c1[c] = 0; } this.ecn = Math.round([0.374, 0.374, 0.242, 0.281][a] * SR); }   // (the echo: three sixteenths of each song)
  }
  // a voice not in use, else the one longest gone, the released ones first
  voice() { let best = null, s = -1; for (let i = 0; i < this.V.length; i++) { const v = this.V[i]; if (!v.on) return v; const q = v.age + (v.held ? 0 : 1e9); if (q > s) { s = q; best = v; } } this.stolen++; return best; }
  note(id, ch, k, n, vel) {
    // (the grass: the game cuts it and starts it again some ten times a second, a flutter the AdLib, without a voice for it,
    // never let anyone hear. So a cut lets it die away, and a new one meanwhile is the same one going on)
    if (k === SKI2) for (let i = 0; i < this.V.length; i++) { const w = this.V[i]; if (w.on && w.k === SKI2 && w.ch === ch && !w.n[VKD]) { w.id = id; w.held = true; w.st = 0; return; } }
    const v = this.voice(), x = vel / 127; v.id = id; v.ch = ch; v.k = k; v.held = true; v.age = 0; v.st = 0; v.n[VE] = 0.0; v.n[VKILL] = 1; v.n[VKD] = 0; v.n[VV] = x; v.n[VZ] = (id * 7919 + 13) | 1;
    v.n[VP] = v.n[VQ] = v.n[VW] = 0.0; v.n[VU] = 0.25; v.n[VC1] = v.n[VD1] = v.n[VC2] = v.n[VD2] = v.n[VC3] = v.n[VD3] = v.n[VX1] = v.n[VY1] = v.n[VAP] = v.n[VLP] = 0.0; this.live[ch] = 1;
    if (k === DRUM || SHOT[k]) { v.pos = 0;
      if (k === DRUM) { const s = kit[n] || (n < 30 ? kit[24] : kit[39]), o = s.length ? s[id % s.length] : s, h = HIT[n] || HIT[39], hat = n === 30 || n === 32 || n === 39;
        if (n === 30 || n === 32) for (let i = 0; i < this.V.length; i++) { const w = this.V[i]; if (w.on && w !== v && w.k === DRUM && w.A === kit[32][0].a) this.stop(w); }   // (the pedal closes on an open hat)
        v.A = o.a; v.B = o.b; const l = h[0] * (hat ? 0.6 + 0.4 * x : 0.42 + 0.58 * x); v.ga = l; v.gb = l * (hat ? 0.3 + 1.1 * x : 0.35 + 0.9 * x * x); v.rev = h[2]; this.place(v, h[1]); }
      else { v.A = shots[k]; v.B = SIN; v.gb = 0; v.ga = SHOT[k]; v.rev = 0.08; this.place(v, 0); }
      v.len = v.A.length; v.on = true; return; }
    // (the AdLib's strat and horns sound an octave above the score: their waves are rectified sines, which go round twice a turn)
    v.len = 0; const I = INS[k] || INS[PLAIN]; if (!INS[k]) v.k = PLAIN; v.n[VF] = midi(n) * (v.k === STRT || v.k === HRN1 || v.k === HRN2 ? 2 : 1); v.n[VG] = I.lev * (0.45 + 0.55 * x); v.rev = I.rev; this.place(v, I.pan[ch & 1]);
    if (v.k === STRT || v.k === GUIT) this.pluck(v, x); v.on = true;
  }
  place(v, p) { const a = (p + 1) * Math.PI / 4; v.pl = Math.cos(a) * Math.SQRT2; v.pr = Math.sin(a) * Math.SQRT2; }
  // a string pulled aside at a point and let go: how it moves (two level stretches, as long as the string's two parts), softened when plucked gently
  pluck(v, x) { const S = v.str, n = clamp(Math.floor(SR / v.n[VF]) + 2, 16, KS - 2), at = Math.round(n * (v.k === GUIT ? 0.13 : 0.18)), s = 0.62 - 0.45 * x; let y = 0, m = 0; seed = 4711;
    for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) { const e = (i < at ? 1 : -at / (n - at)) + 0.12 * rnd(); y += (e - y) * (1 - s); if (r) { S[i] = y; m += y; } } m /= n; for (let i = 0; i < n; i++) S[i] -= m; v.pos = n; }
  // ---- one step of a voice into T
  sing(v) {
    const I = INS[v.k], c = v.ch, x = v.n[VV], t = v.age / SR, f0 = v.n[VF]; let e0 = v.n[VE], e1;
    if (v.held && v.age > 30 * SR && v.k !== SKID && v.k !== SKI2) v.held = false;   // (no note hangs, whatever is missed)
    if (!v.held && v.st < 2) v.st = 2;
    if (v.st === 0) { e1 = e0 + I.a; if (e1 >= 1) { e1 = 1; v.st = 1; } } else if (v.st === 1) e1 = I.s + (e0 - I.s) * I.d; else { e1 = e0 * I.r; if (e1 < 2e-4) { e1 = 0; v.on = false; } }
    v.n[VE] = e1;
    // (the wheel's vibrato, controller 1, for all that have it; the lead's own, coming in on a long note, as the AdLib's)
    const mod = this.c1[c] / 127, own = v.k === LEAD ? clamp((t - 0.28) * 4, 0, 1) * 4 : v.k === HRN1 || v.k === HRN2 ? clamp((t - 0.4) * 3, 0, 1) * 3 : 0; v.n[VU] += 5.6 * B / SR; if (v.n[VU] >= 1) v.n[VU] -= 1;
    const cents = this.bn[c] * (200 / 8192) + sn(v.n[VU]) * (own + 10 * mod) - (v.k === HRN1 || v.k === HRN2 ? 45 * E(-t / 0.022) : 0), f = cents ? f0 * Math.pow(2, cents / 1200) : f0;
    const g = v.n[VG]; Q[0] = f; Q[1] = x; Q[2] = t; Q[3] = e0 * g; Q[4] = (e1 - e0) * g / B;
    switch (v.k) {
      case BASS: this.bass(v); break;
      case STRT: this.string(v); break;
      case GUIT: this.string(v); break;
      case KEYS: this.keys(v); break;
      case SKID: this.skid(v); break;
      case SKI2: this.dirt(v); break;
      case LEAD: Q[5] = f * 0.9971; Q[6] = f * 1.0012; Q[8] = 1.05; Q[7] = clamp((450 + 1100 * x + f * 1.4) * (1 + 1.5 * E(-t / 0.09)), 200, Math.min(12000, TOP)); this.saw3(v, true); break;
      default: Q[5] = f * 1.0046; Q[6] = f * 0.9957; Q[8] = 1; Q[7] = clamp((420 + 2000 * x + f * 0.55) * (0.45 + 0.8 * (1 - E(-t / 0.022)) * (0.6 + 0.65 * E(-t / 0.16))), 200, Math.min(11000, TOP)); this.saw3(v, false); }
  }
  // a saw and two quiet ones beside it, a little out of tune (or one, and a pulse), through a filter of two poles. Quiet: as
  // loud as the first they'd cancel it, every long note hollow at the same moment; the movement is the chorus's
  saw3(v, pulse) {
    let a = Q[3]; const fa = Q[0], fb = Q[5], fc = Q[6], cut = Q[7], q = Q[8], da = Q[4], ta = saws[bandOf(fa)], tb = saws[bandOf(fb)], tc = saws[bandOf(fc)], da_ = fa / SR, db = fb / SR, dc = fc / SR; let p = v.n[VP], r = v.n[VQ], w = v.n[VW], c1 = v.n[VC1], d1 = v.n[VD1], y1 = v.n[VY1];
    const G = Math.tan(Math.PI * cut / SR), k = 1 / q, a1 = 1 / (1 + G * (G + k)), a2 = G * a1, a3 = G * a2, lk = clamp(cut * 2.6, 3000, 15000) / SR * TAU, lf = lk / (1 + lk);
    for (let i = 0; i < B; i++) {
      let x = p * N, j = x | 0, s = ta[j] + (ta[j + 1] - ta[j]) * (x - j); x = r * N; j = x | 0; s += (tb[j] + (tb[j + 1] - tb[j]) * (x - j)) * 0.09; x = w * N; j = x | 0; let o = tc[j] + (tc[j + 1] - tc[j]) * (x - j);
      if (pulse) { x = (w + 0.36) * N; if (x >= N) x -= N; j = x | 0; o -= tc[j] + (tc[j + 1] - tc[j]) * (x - j); o *= 0.7; }
      s = (s + o * 0.07) * 0.85; p += da_; if (p >= 1) p -= 1; r += db; if (r >= 1) r -= 1; w += dc; if (w >= 1) w -= 1;
      const v3 = s - d1, v1 = a1 * c1 + a2 * v3, v2 = d1 + a2 * c1 + a3 * v3; c1 = 2 * v1 - c1; d1 = 2 * v2 - d1; y1 += (v2 - y1) * lf; T[i] = y1 * a; a += da;
    } v.n[VP] = p; v.n[VQ] = r; v.n[VW] = w; v.n[VC1] = c1; v.n[VD1] = d1; v.n[VY1] = y1;
  }
  bass(v) {
    let a = Q[3]; const f = Q[0], x = Q[1], t = Q[2], da = Q[4], ta = saws[bandOf(f)], tb = saws[bandOf(f * 2)], d = f / SR, cut = clamp(420 + f * 3 + 300 * x + (500 + 3200 * x) * E(-t / 0.09), 120, Math.min(6000, TOP)), G = Math.tan(Math.PI * cut / SR), k = 0.75, a1 = 1 / (1 + G * (G + k)), a2 = G * a1, a3 = G * a2, ix = (0.16 + 0.24 * x) * (0.55 + 0.6 * E(-t / 0.16)), dr = 0.7 + 0.35 * x;
    let p = v.n[VP], c1 = v.n[VC1], d1 = v.n[VD1];
    for (let i = 0; i < B; i++) { let z = p * N, j = z | 0, s = (ta[j] + (ta[j + 1] - ta[j]) * (z - j)) * 0.45; z *= 2; if (z >= N) z -= N; j = z | 0; s -= (tb[j] + (tb[j + 1] - tb[j]) * (z - j)) * 0.62; const v3 = s - d1, v1 = a1 * c1 + a2 * v3, v2 = d1 + a2 * c1 + a3 * v3; c1 = 2 * v1 - c1; d1 = 2 * v2 - d1;
      const y = (v2 - sn(p * 2) * 0.45 + sn(p * 3) * 0.1 + sn(p + ix * sn(p * 2)) * 0.2) * dr; T[i] = y; p += d; if (p >= 1) p -= 1; }
    v.n[VP] = p; v.n[VC1] = c1; v.n[VD1] = d1; Q[8] = v.n[VX1]; shape(); v.n[VX1] = Q[8]; for (let i = 0; i < B; i++) { T[i] *= a; a += da; }
  }
  keys(v) {
    let a = Q[3]; const f = Q[0] * 0.5, x = Q[1], t = Q[2], da = Q[4], d = f / SR, i1 = (0.12 + 0.2 * x) * (0.4 + 0.6 * E(-t / 0.5)), i2 = 0.09 * x * E(-t / 0.07), g2 = 0.45, i3 = (0.05 + 0.14 * x) * (0.35 + 0.65 * E(-t / 0.3)); let p = v.n[VP], q = v.n[VQ];
    for (let i = 0; i < B; i++) { T[i] = (sn(p + i1 * sn(p) + i2 * sn(p * 11)) * 0.7 + g2 * sn(q + i3 * sn(q * 3))) * a; a += da; p += d; if (p >= 1) p -= 1; q += d * 1.0018; if (q >= 1) q -= 1; }
    v.n[VP] = p; v.n[VQ] = q;
  }
  // a plucked string: what runs round a loop as long as its note, dulled a little each time; a clean one, or into the amplifier
  string(v) {
    let a = Q[3]; const f = Q[0], x = Q[1], da = Q[4], S = v.str, dist = v.k === GUIT, s = dist ? 0.30 - 0.12 * x : 0.34 - 0.16 * x, t60 = v.held ? (dist ? 0.8 + 2.4 * x : 2.6) : 0.16, G = Math.pow(10, -3 / (f * t60)), L = clamp(SR / f - s, 8, KS - 4); let M = Math.floor(L - 0.5); const fr = L - M, k = (1 - fr) / (1 + fr);
    let pos = v.pos, lp = v.n[VLP], ap = v.n[VAP], x1 = v.n[VX1], c1 = v.n[VC1], d1 = v.n[VD1], c2 = v.n[VC2], d2 = v.n[VD2], u = v.n[VD3], h = v.n[VC3]; const M1 = KS - 1, pk = Math.round(L * (dist ? 0.09 : 0.23));
    const g1 = Math.tan(Math.PI * Math.min(dist ? 3300 : 3000, TOP) / SR), q1 = dist ? 1 / 1.1 : 1.3, a1 = 1 / (1 + g1 * (g1 + q1)), a2 = g1 * a1, a3 = g1 * a2, hc = 1 - E(-TAU * (dist ? 130 : 90) / SR), dr = dist ? 5 + 9 * x : 1;
    for (let i = 0; i < B; i++) {
      const o = S[pos - M & M1], z = k * o + x1 - k * ap; x1 = o; ap = z;   // (the fraction of a sample left over: an all-pass)
      const n = G * ((1 - s) * z + s * lp); lp = z; S[pos & M1] = n + 1e-18; const y = n - 0.85 * S[pos - pk & M1]; pos++;
      h += (y - h) * hc; T[i] = dist ? (y - h) * dr + 0.12 : y - h;
    }
    if (dist) { Q[8] = v.n[VY1]; shape(); v.n[VY1] = Q[8]; }
    for (let i = 0; i < B; i++) {
      let w = T[i], v3 = w - d1, v1 = a1 * c1 + a2 * v3, v2 = d1 + a2 * c1 + a3 * v3; c1 = 2 * v1 - c1; d1 = 2 * v2 - d1; w = v2;
      if (dist) { v3 = w - d2; v1 = a1 * c2 + a2 * v3; v2 = d2 + a2 * c2 + a3 * v3; c2 = 2 * v1 - c2; d2 = 2 * v2 - d2; u += (v2 - u) * hc; w = v2 - u; }
      T[i] = w * a; a += da;
    } v.pos = pos; v.n[VLP] = lp; v.n[VAP] = ap; v.n[VX1] = x1; v.n[VC1] = c1; v.n[VD1] = d1; v.n[VC2] = c2; v.n[VD2] = d2; v.n[VD3] = u; v.n[VC3] = h;
  }
  // tyres on the road: two of them letting go and catching again, each at a wavering pitch, and the rubber's hiss
  skid(v) {
    let a = Q[3]; const t = Q[2], da = Q[4];
    let z = v.n[VZ]; z ^= z << 13; z ^= z >>> 17; z ^= z << 5; const r = z / 2147483648; v.n[VLP] += (r - v.n[VLP]) * 0.012; v.n[VAP] += (z % 1000 / 1000 - v.n[VAP]) * 0.02; v.n[VX1] += (r - v.n[VX1]) * 0.15;   // (slow and quick wandering)
    const on = 1 - 0.22 * E(-t / 0.05), f = 655 * on * (1 + 0.75 * v.n[VLP] + 0.05 * v.n[VX1]), f2 = 883 * on * (1 + 0.8 * v.n[VAP] - 0.05 * v.n[VX1]), t1 = saws[bandOf(f)], t2 = saws[bandOf(f2)], d = f / SR, d2 = f2 / SR, G = Math.tan(Math.PI * 1500 / SR), k = 0.9, a1 = 1 / (1 + G * (G + k)), a2 = G * a1, a3 = G * a2, l1 = 0.62 + 3 * v.n[VAP], l2 = 0.5 - 3 * v.n[VLP];
    let p = v.n[VP], q = v.n[VQ], c1 = v.n[VC1], e1 = v.n[VD1], c2 = v.n[VC2], e2 = v.n[VD2];
    for (let i = 0; i < B; i++) { z ^= z << 13; z ^= z >>> 17; z ^= z << 5; const n = z / 2147483648; let x = p * N, j = x | 0, s = (t1[j] + (t1[j + 1] - t1[j]) * (x - j)) * l1; x = q * N; j = x | 0; s += (t2[j] + (t2[j + 1] - t2[j]) * (x - j)) * l2;
      p += d * (1 + n * 0.05); if (p >= 1) p -= 1; q += d2 * (1 + n * 0.05); if (q >= 1) q -= 1; s = s * (0.8 + 0.25 * n) + n * 0.6;
      let v3 = s - e1, v1 = a1 * c1 + a2 * v3, v2 = e1 + a2 * c1 + a3 * v3; c1 = 2 * v1 - c1; e1 = 2 * v2 - e1; const b = v1 * 0.8 + v2 * 0.45; v3 = b - e2; v1 = a1 * c2 + a2 * v3; v2 = e2 + a2 * c2 + a3 * v3; c2 = 2 * v1 - c2; e2 = 2 * v2 - e2;
      T[i] = (v2 * 0.7 + v1 * 0.5) * a; a += da; }
    v.n[VZ] = z; v.n[VP] = p; v.n[VQ] = q; v.n[VC1] = c1; v.n[VD1] = e1; v.n[VC2] = c2; v.n[VD2] = e2;
  }
  // on grass and dirt: a low rush, and clods and stones against the underside (the AdLib has no voice for this one)
  dirt(v) {
    let a = Q[3]; const da = Q[4];
    let z = v.n[VZ], c1 = v.n[VC1], d1 = v.n[VD1], c2 = v.n[VC2], d2 = v.n[VD2], p = v.n[VP], w = v.n[VW]; const G = Math.tan(Math.PI * 340 / SR), k = 1.1, a1 = 1 / (1 + G * (G + k)), a2 = G * a1, a3 = G * a2, H = Math.tan(Math.PI * (900 + 700 * v.n[VQ]) / SR), b1 = 1 / (1 + H * (H + 0.45)), b2 = H * b1, b3 = H * b2, fall = E(-1 / (0.006 * SR));
    for (let i = 0; i < B; i++) { z ^= z << 13; z ^= z >>> 17; z ^= z << 5; const n = z / 2147483648; if ((z & 0xFFFFF) < 1300) { p = 0.35 + (z >>> 21) / 2600; v.n[VQ] = (z >>> 20 & 255) / 255; } p *= fall; w += (n - w) * 0.0009;
      let v3 = n * (0.85 + 6 * w) - d1, v1 = a1 * c1 + a2 * v3, v2 = d1 + a2 * c1 + a3 * v3; c1 = 2 * v1 - c1; d1 = 2 * v2 - d1; let s = v2 * 1.9; v3 = n * p - d2; v1 = b1 * c2 + b2 * v3; v2 = d2 + b2 * c2 + b3 * v3; c2 = 2 * v1 - c2; d2 = 2 * v2 - d2; T[i] = (s + v1 * 1.5) * a; a += da; }
    v.n[VZ] = z; v.n[VC1] = c1; v.n[VD1] = d1; v.n[VC2] = c2; v.n[VD2] = d2; v.n[VP] = p; v.n[VW] = w;
  }
  // ---- an engine, one step into T; its revs glide from one of the game's values to the next in the 10 ms between them, no slower
  engine(e) {
    if (e.n > 0) { e.q[EF] += e.q[ED]; if (--e.n === 0) e.q[EF] = e.q[ET]; }
    const f = Math.max(1, e.q[EF]), rev = f * 11, cy = rev / 120, d = cy / SR, tb = motors[e.h][clamp(Math.ceil(2 * Math.log2(cy / CYC0)), 0, 13) | 0], n = e.h ? 6 : 8, s = e.s, J = e.J, r = clamp((rev - 800) / 6800, 0, 1.2), to = e.q[ET] > 0 ? 1 : 0;
    // (the intake's breath: more with the revs, and a little more while they climb. The game says nothing of the throttle: the climb is all there is to go by)
    e.q[ESLOW] += (f - e.q[ESLOW]) * 0.006; e.q[ELOAD] += (clamp((f - e.q[ESLOW]) / f * 9, 0, 1) - e.q[ELOAD]) * 0.004; const br = (0.2 + 0.55 * r) * (1 + 0.45 * e.q[ELOAD]), gain = 1.1 - 0.1 * clamp((r - 0.2) * 2.5, 0, 1) + 0.4 * clamp(1 - r * 3.1, 0, 1);   // (more of it at low revs, where the AdLib's stands out)
    const sc = e.h ? 1.13 : 1, F0 = 92 * sc, F1 = 205 * sc, F2 = 430 * sc, F3 = 980 * sc, F4 = 900 + 1300 * r;
    co(F0, 0.8, 0); co(F1, 0.6, 4); co(F2, 0.55, 8); co(F3, 0.6, 12); co(F4, 0.9, 16);
    let p = e.q[EP], z = e.q[EZ], i0 = e.i, lp = e.q[ELP], hp = s[12], g = e.q[EON]; const dg = (to - g) / (to ? 6 : 12), step = dg / B, dr = 1.1 + 0.7 * r, lc = 1 - E(-TAU * (3600 + 2400 * r) / SR), hc = 1 - E(-TAU * 28 / SR);
    for (let i = 0; i < B; i++) {
      const x = p * N, j = x | 0; let y = tb[j] + (tb[j + 1] - tb[j]) * (x - j); const u = p * n, iu = u | 0; if (iu !== i0) { z ^= z << 13; z ^= z >>> 17; z ^= z << 5; J[iu] = 1 + z / 2147483648 * 0.16; i0 = iu; }   // (no two firings quite alike)
      const jn = J[iu], jp = J[iu ? iu - 1 : n - 1], uf = (u - iu) * 4, m = uf < 1 ? jp + (jn - jp) * uf : jn; y *= m; p += d; if (p >= 1) p -= 1;
      z ^= z << 13; z ^= z >>> 17; z ^= z << 5; const w = z / 2147483648 * (0.35 + (y > 0 ? y : 0) * 1.7);
      let v3 = y - s[1], v1 = C[0] * s[0] + C[1] * v3, v2 = s[1] + C[1] * s[0] + C[2] * v3; s[0] = 2 * v1 - s[0]; s[1] = 2 * v2 - s[1]; let o = v1 * 0.95 + v2 * 0.35;
      v3 = y - s[3]; v1 = C[4] * s[2] + C[5] * v3; v2 = s[3] + C[5] * s[2] + C[6] * v3; s[2] = 2 * v1 - s[2]; s[3] = 2 * v2 - s[3]; o += v1 * 0.8;
      v3 = y - s[5]; v1 = C[8] * s[4] + C[9] * v3; v2 = s[5] + C[9] * s[4] + C[10] * v3; s[4] = 2 * v1 - s[4]; s[5] = 2 * v2 - s[5]; o += v1 * 0.62;
      v3 = y + w * 0.12 - s[7]; v1 = C[12] * s[6] + C[13] * v3; v2 = s[7] + C[13] * s[6] + C[14] * v3; s[6] = 2 * v1 - s[6]; s[7] = 2 * v2 - s[7]; o += v1 * 0.5;
      v3 = w - s[9]; v1 = C[16] * s[8] + C[17] * v3; v2 = s[9] + C[17] * s[8] + C[18] * v3; s[8] = 2 * v1 - s[8]; s[9] = 2 * v2 - s[9]; T[i] = o * dr + v1 * br;
    }
    Q[8] = e.q[EX1]; shape(); e.q[EX1] = Q[8];
    for (let i = 0; i < B; i++) { lp += (T[i] - lp) * lc; hp += (lp - hp) * hc; T[i] = (lp - hp) * g * gain; g += step;
    }
    e.q[EP] = p; e.q[EZ] = z; e.i = i0; e.q[ELP] = lp; s[12] = hp; e.q[EON] = Math.abs(to - g) < 0.002 ? to : g; if (!to && e.q[EON] === 0) { e.q[EF] = 0; s.fill(0); e.q[EX1] = e.q[ELP] = 0; }
  }
  // ---- 32 samples of everything
  step(t0) {
    const F = this.F, wr = Atomics.load(this.I, 0); if (wr - this.rd > RING - 64) this.take();   // (more than the ring holds went by, the sound held up for minutes: from what stands now)
    // (each when it is due. What piled up while the sound was held up is not played after all, only what lasts is taken from
    // it: a note more than 0.3 s older than the newest event known. By the events' own times, not by the clock: with slow
    // headphones every one comes late. And a time far ahead, the computer's clock put right meanwhile, is not waited for)
    const due = t0 + B / 2 / SR, old = this.rd < wr && !this.again ? F[((wr - 1) % RING) * 4] - 300 : 0;
    while (this.rd < wr) { const j = (this.rd % RING) * 4; if (this.offset != null) { const at = (F[j] - this.offset) / 1000 + this.lat; if (at > due && at < due + 3) break; } this.event(j, F[j] < old); this.rd++; }
    const { dl, dr, sl, sr, cs, es, cg, cg1, live, chv, c7, bn, bend } = this; dl.fill(0); dr.fill(0); sl.fill(0); sr.fill(0); cs.fill(0); es.fill(0);
    for (let c = 0; c < 24; c++) { const g = LOUD[clamp(chv[c], 0, 127) | 0] * (c < 16 ? 0.6 + 0.4 * clamp(c7[c], 0, 127) / 127 : 1); cg[c] = live[c] ? cg1[c] : g; cg1[c] = cg[c] + (g - cg[c]) * 0.3; if (g === 0 && cg1[c] < 1e-5) cg1[c] = 0; live[c] = 0; bn[c] += (bend[c] - bn[c]) * 0.35; }
    for (let h = 0; h < this.V.length; h++) { const v = this.V[h]; if (!v.on) continue; const c = v.ch; live[c] = 1; let g0 = v.n[VKILL], g1 = v.n[VKD] ? Math.max(0, v.n[VKILL] - v.n[VKD]) : v.n[VKILL]; v.n[VKILL] = g1; if (v.n[VKD] && g1 === 0) v.on = false; g0 *= cg[c]; g1 *= cg1[c]; const dg = (g1 - g0) / B, pl = v.pl, pr = v.pr, rl = v.rev * pl, rr = v.rev * pr;
      if (v.len) { const A = v.A, Q = v.B, ga = v.ga, gb = v.gb, m = Math.min(B, v.len - v.pos), qn = gb ? Q.length : 0; let k = v.pos, i = 0; for (; i < m; i++, k++) { T[i] = A[k] * ga + (k < qn ? Q[k] * gb : 0); } for (; i < B; i++) T[i] = 0; v.pos = k; if (k >= v.len) v.on = false; } else this.sing(v);
      v.age += B; if (g0 === 0 && g1 === 0) continue;
      const I_ = v.len ? null : INS[v.k], ch = I_ ? I_.cho : 0, ec = I_ ? I_.echo : 0;
      if (ch || ec) for (let i = 0; i < B; i++) { const x = T[i] * g0; g0 += dg; dl[i] += x * pl * (1 - ch * 0.4); dr[i] += x * pr * (1 - ch * 0.4); sl[i] += x * rl; sr[i] += x * rr; cs[i] += x * ch; es[i] += x * ec; }
      else for (let i = 0; i < B; i++) { const x = T[i] * g0; g0 += dg; dl[i] += x * pl; dr[i] += x * pr; sl[i] += x * rl; sr[i] += x * rr; } }
    for (let h = 0; h < 2; h++) { const e = this.eng[h]; if (e.ch < 0 || !(e.q[EF] > 0 && e.q[ET] > 0 || e.q[EON] > 0)) continue; this.engine(e); const c = e.ch; live[c] = 1; let g = cg[c] * ENGLEV; const dg = (cg1[c] * ENGLEV - g) / B; for (let i = 0; i < B; i++) { const x = T[i] * g; g += dg; dl[i] += x; dr[i] += x; sl[i] += x * 0.04; sr[i] += x * 0.04; } }
    this.chorus(); this.echo(); this.room(); this.master();
  }
  // two copies, a few ms late and slowly drifting opposite ways, one each side
  chorus() { const { cs, dl, dr, sl, sr, chb } = this; let i0 = this.chi, p = this.m[MCHP]; const ms = SR / 1000, m1 = sn(p), m2 = sn(p + 0.31), a = (9 + 1.9 * m1 + 0.5 * m2) * ms, b = (9 - 1.9 * m1 - 0.5 * m2) * ms; p += 0.62 * B / SR; if (p >= 1) p -= 1; const m3 = sn(p), m4 = sn(p + 0.31), da = ((9 + 1.9 * m3 + 0.5 * m4) * ms - a) / B, db = -da; let A = a, D = b;
    for (let i = 0; i < B; i++) { chb[i0 & CHM] = cs[i]; const ia = A | 0, fa = A - ia, ib = D | 0, fb = D - ib, x = chb[i0 - ia & CHM], y = chb[i0 - ib & CHM], l = (x + (chb[i0 - ia - 1 & CHM] - x) * fa) * 0.72, r = (y + (chb[i0 - ib - 1 & CHM] - y) * fb) * 0.72; dl[i] += l; dr[i] += r; sl[i] += l * 0.1; sr[i] += r * 0.1; i0++; A += da; D += db; } this.chi = i0 & CHM; this.m[MCHP] = p; }
  // the lead's echo: once, dull and low; hushed when the music is cut, until what was in it has gone by
  echo() { const { es, dl, dr, sl, sr, ecb } = this, n = this.ecn, k = 1 - E(-TAU * 2200 / SR); if (this.ecr > 0) this.ecr--; let i0 = this.eci, l = this.m[MECL], g = this.m[MECG]; const g1 = g + ((this.ecr > 0 ? 0 : 1) - g) * 0.15, dg = (g1 - g) / B; this.m[MECG] = g1;
    for (let i = 0; i < B; i++) { ecb[i0 & ECM] = es[i] + 1e-18; l += (ecb[i0 - n & ECM] - l) * k; const x = l * g; g += dg; dl[i] += x * 0.75; dr[i] += x * 0.75; sl[i] += x * 0.3; sr[i] += x * 0.3; i0++; } this.eci = i0 & ECM; this.m[MECL] = l; }
  room() { const { sl, sr, dl, dr, RB, RL, RG, rs, dfb, dfn } = this, M = RBM, b0 = RB[0], b1 = RB[1], b2 = RB[2], b3 = RB[3], b4 = RB[4], b5 = RB[5], b6 = RB[6], b7 = RB[7], n0 = RL[0], n1 = RL[1], n2 = RL[2], n3 = RL[3], n4 = RL[4], n5 = RL[5], n6 = RL[6], n7 = RL[7]; let w = this.ri; const e0 = dfb[0], e1 = dfb[1], e2 = dfb[2], e3 = dfb[3], m0 = dfn[0], m1 = dfn[1], m2 = dfn[2], m3 = dfn[3], dk = 0.38, hk = 1 - E(-TAU * 170 / SR); let ha = this.rh[0], hb = this.rh[1];   // (nothing low goes in: a small room's low notes would pull the bass and the motor to one side)
    for (let i = 0; i < B; i++, w++) {
      ha += (sl[i] - ha) * hk; hb += (sr[i] - hb) * hk; let a = sl[i] - ha + 1e-18, b = sr[i] - hb + 1e-18, t; t = e0[w - m0 & DFM]; let u = a + t * -0.6; e0[w & DFM] = u; a = t + u * 0.6; t = e1[w - m1 & DFM]; u = b + t * -0.6; e1[w & DFM] = u; b = t + u * 0.6; t = e2[w - m2 & DFM]; u = a + t * -0.55; e2[w & DFM] = u; a = t + u * 0.55; t = e3[w - m3 & DFM]; u = b + t * -0.55; e3[w & DFM] = u; b = t + u * 0.55;
      const x0 = rs[0] += (b0[w - n0 & M] * RG[0] - rs[0]) * (1 - dk), x1 = rs[1] += (b1[w - n1 & M] * RG[1] - rs[1]) * (1 - dk), x2 = rs[2] += (b2[w - n2 & M] * RG[2] - rs[2]) * (1 - dk), x3 = rs[3] += (b3[w - n3 & M] * RG[3] - rs[3]) * (1 - dk), x4 = rs[4] += (b4[w - n4 & M] * RG[4] - rs[4]) * (1 - dk), x5 = rs[5] += (b5[w - n5 & M] * RG[5] - rs[5]) * (1 - dk), x6 = rs[6] += (b6[w - n6 & M] * RG[6] - rs[6]) * (1 - dk), x7 = rs[7] += (b7[w - n7 & M] * RG[7] - rs[7]) * (1 - dk);
      dl[i] += (x0 + x2 - x4 + x6) * 0.62; dr[i] += (x1 - x3 + x5 + x7) * 0.62;
      const q = (x0 + x1 + x2 + x3 + x4 + x5 + x6 + x7) * 0.25;   // (what leaves each goes to all: a Householder mix, no gain lost or won)
      b0[w & M] = a + x0 - q; b1[w & M] = b + x1 - q; b2[w & M] = a + x2 - q; b3[w & M] = b + x3 - q; b4[w & M] = a + x4 - q; b5[w & M] = b + x5 - q; b6[w & M] = a + x6 - q; b7[w & M] = b + x7 - q;
    } this.ri = w & M; this.rh[0] = ha; this.rh[1] = hb; }
  // nothing under 22 Hz; and the peaks held under full scale, seen 32 samples ahead, so that the level bends and is never cut off
  master() { const { dl, dr, pL, pR, oL, oR, hp } = this, k = 1 - E(-TAU * 22 / SR); let pk = 1e-9, sum = 0, a = hp[0], b = hp[1]; for (let i = 0; i < B; i++) { a += (dl[i] - a) * k; b += (dr[i] - b) * k; const l = dl[i] = (dl[i] - a) * OUT, r = dr[i] = (dr[i] - b) * OUT, m = Math.max(Math.abs(l), Math.abs(r)); if (m > pk) pk = m; sum += l + r; } hp[0] = a; hp[1] = b;
    if (!(sum - sum === 0)) throw new Error('the card lost its head');   // (not a number: the page turns the AdLib up instead)
    const req = Math.min(1, 0.97 / pk), to = Math.min(this.m[MREQ], req, this.m[MLG] + (1 - this.m[MLG]) * 0.006); let g = this.m[MLG]; const dg = (to - g) / B;
    for (let i = 0; i < B; i++) { oL[i] = pL[i] * g; oR[i] = pR[i] * g; g += dg; pL[i] = dl[i]; pR[i] = dr[i]; } this.m[MLG] = to; this.m[MREQ] = req; if (to < this.m[MLOW]) this.m[MLOW] = to; }
  process(_, outputs) {
    const out = outputs[0], L = out[0], R = out[1] || L, n = L.length; if (!this.I) return true; const dt = 1 / SR, q = this.m[MVG], dv = (this.vol - q) / n; let v = q;
    for (let s = 0; s < n; s++) { if (this.op >= B) { this.step(currentTime + s * dt); this.op = 0; } const i = this.op++; v += dv; const l = this.oL[i] * v, r = this.oR[i] * v;
      if (R !== L) { L[s] = clamp(l, -1, 1); R[s] = clamp(r, -1, 1); } else L[s] = clamp((l + r) * 0.5, -1, 1); } this.m[MVG] = this.vol; return true;
  }
}
registerProcessor('stunts-card', Card);
