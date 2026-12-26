// The game's score for a sound card of our own, taken from the game's sequencer itself (seg028), one step before a card
// is asked for a voice: so it is whole whatever card the game thinks it has (it runs with /sad, and the AdLib driver
// goes on as ever beside it), needs none of the Roland files, and knows every note's instrument by name, also where the
// game's own bank has no such voice. Works on all four versions (the procedures' names are the maps').
//   ScoreFeed(pc, StuntsCode, emit): null when in place, else what is missing; emit(time in ms, kind, a, b, c, d)
//    'song' name                      a song's or an effect's music is about to start (its four letters)
//    'on'   id, ch, name, note, vel   a note begins (ch 0..15 music, 16..23 a race's effects); note 255: the engine
//    'off'  id                        it ends (its written length is up, or its channel was told to stop)
//    'cut'  ch, ch2                   everything on these channels silent at once
//   (a new song sets its channels' volume back to 127 without saying so: told here before the first note that has it)
//    'vol'  ch, 0..127    'ctl' ch, controller, value    'bend' ch, -8192..8191   'tempo' beats a minute
//    'eng'  ch, frequency (rpm / 11 with the Doppler shift in it, to a sixteenth), level 0..127
//    'bad'  what went wrong in here (once)
// CardRing(sab, T0): such an emit that writes it all to the card's shared buffer (its layout: card-worklet.js), names and
// kinds as numbers; T0 is added to the times.
(function (root) {
  root.ScoreFeed = (pc, C, emit) => {
    const P = C.P, S = C.SYM, DS = C.DSEG, CH = S.audiochunks_unk, REC = S.unk_45A26, ENG = S.audiotimers, rw = (o, s = DS) => pc.rw(s, o & 0xFFFF), rb = o => pc.rb(DS, o & 0xFFFF);
    const need = ['sub_38DE6', 'sub_3963C', 'sub_39700', 'sub_38AC4', 'sub_38156', 'audio_driver_func1E', 'audio_unk2', 'sub_38AEA', 'sub_38BEA', 'audio_map_song_instruments', 'init_audio_resources', 'audio_driver_timer'].filter(n => !P[n]);
    if (need.length || CH == null || REC == null || ENG == null) return 'missing ' + need.join(' ');
    const CL = (S.audiochunks_unk2 - CH) / 16;   // (a channel's record: 4Ch bytes, 48h in the two versions of 1990)
    const lin = (s, o) => ((s << 4) + o) & 0xFFFFF, arg = (r, n) => pc.rw(r.ss, (r.sp + 4 + n * 2) & 0xFFFF), T = () => pc.inIrq && pc.tickTime ? pc.tickTime : pc.now();
    const names = new Map(), inst = new Array(24).fill(''), live = new Map(), volw = new Array(24).fill(127); let id = 0;   // (live: id -> [channel, steps left])
    const bad = x => { if (!broken) { broken = true; emit(0, 'bad', String(x && x.message || x)); } }; let broken = false;   // (a fault in here never stops the game)
    // (each wrapped with what to do before and after; a procedure entered in its middle, e set, is left alone)
    const wrap = (n, before, after) => { const g = P[n]; P[n] = function (r, m, PP, e) { if (e) return g(r, m, PP, e); let k; try { k = before && before(r); } catch (x) { bad(x); } const o = g(r, m, PP, e); if (after) try { after(r, k); } catch (x) { bad(x); } return o; }; };
    wrap('init_audio_resources', r => { emit(T(), 'song', pc.cstr(DS, arg(r, 4)).trim()); });
    // a song's table of instrument names (HDR1 + 7, four letters each): the game writes the bank's far pointers over them
    wrap('audio_map_song_instruments', r => { const M = pc.mem, b = lin(arg(r, 1), arg(r, 0)), n = M[b + 4] | M[b + 5] << 8, s = o => String.fromCharCode(M[o], M[o + 1], M[o + 2], M[o + 3]).replace(/\0/g, '');
      for (let i = 0; i < n; i++) if (s(b + 6 + 4 * i) === 'HDR1') { const p = b + 6 + 4 * n + 4 * i, h = b + 6 + 8 * n + (M[p] | M[p + 1] << 8 | M[p + 2] << 16); for (let j = 0; j < M[h + 6]; j++) { const x = s(h + 7 + 4 * j); if (/^[A-Z0-9]{2,4}$/.test(x)) names.set(h + 7 + 4 * j, x); } } });   // (set up a second time: pointers there already, the names known are kept)
    wrap('sub_38AC4', r => { const c = arg(r, 1); inst[(c - CH) / CL] = names.get(lin(rw(c + 0x30), rw(c + 0x2E)) + 4 * (arg(r, 0) & 255)) || ''; });
    wrap('sub_38DE6', r => { const e = arg(r, 0), c = arg(r, 1), n = rb(e + 4); if (n === 255) return; id++; live.set(id, [c, rw(e + 6) + rw(e + 8) * 65536]); const v = rb(CH + CL * c + 0x28); if (v !== volw[c]) emit(T(), 'vol', c, volw[c] = v); emit(T(), 'on', id, c, inst[c], n, rb(e + 5)); });
    // (a note's length counts down with the music's steps, an effect's with the 100 ticks a second)
    const count = sfx => { for (const [i, v] of live) if ((v[0] > 15) === sfx && --v[1] <= 0) { live.delete(i); emit(T(), 'off', i); } };
    wrap('sub_3963C', () => count(false)); wrap('sub_39700', () => count(true));
    wrap('audio_driver_func1E', r => { const a = arg(r, 0), b = arg(r, 1); for (const [i, v] of live) if (v[0] >= a && v[0] <= b) live.delete(i); emit(T(), 'cut', a, b); });
    wrap('audio_unk2', r => { emit(T(), 'vol', arg(r, 0), volw[arg(r, 0)] = arg(r, 1) & 255); });
    wrap('sub_38AEA', r => { emit(T(), 'ctl', arg(r, 0), arg(r, 1) & 255, arg(r, 2) & 255); });
    wrap('sub_38BEA', r => arg(r, 0), (r, c) => { emit(T(), 'bend', c, rw(CH + CL * c + 0x26) << 16 >> 16); });
    // the engines, from the game's own record of each (smoothed, 100 a second), not from the voice it was given
    const was = [0, 0];
    wrap('audio_driver_timer', null, () => { for (let h = 0; h < 2; h++) { const q = ENG + 0x4C * h, on = rb(q) === 1 && rb(q + 1) === 1, f = on ? (rw(q + 6) + rw(q + 8) * 65536) / 16 : 0, l = on ? rb(q + 0xE) : 0, k = on ? f * 4096 + l + 1 : 0;
      if (k !== was[h]) { was[h] = k; emit(T(), 'eng', rw(q + 2), f, l === 255 ? 0 : l); } } });
    return null;
  };
  const KIND = { song: 0, on: 1, off: 2, cut: 3, vol: 4, ctl: 5, bend: 6, eng: 7 }, SONGS = ['TITL', 'SLCT', 'VICT', 'OVER'];
  // (the instruments the card has, by the numbers it knows them by; the others of the game's banks, which no song of its own
  // uses, by the nearest; a name nobody knows gets a plain voice, 15, never silence)
  const NAMES = { DRUM: 0, BASS: 1, LEAD: 2, STRT: 3, HRN1: 4, HRN2: 5, GUIT: 6, KEYS: 7, ENGI: 8, SKID: 9, SKI2: 10, BUMP: 11, SCRA: 12, CRAS: 13, STAR: 14,
    BLOW: 13, LED2: 2, PLK1: 3, KOTO: 3, BRAS: 4, HRN9: 5, GUT2: 6, ELPI: 7, HRM1: 7, VOXX: 15, SNTH: 15, ORGN: 15 };
  root.CARD_BYTES = 2048 + 4096 * 32;
  root.CardRing = (sab, T0) => {
    const RING = 4096, I = new Int32Array(sab, 0, 2), S = new Float64Array(sab, 64, 102), F = new Float64Array(sab, 2048, RING * 4); S.fill(127, 0, 24); S.fill(127, 48, 72); S[96] = S[99] = -1;
    return (t, kind, a, b, c, d, e) => {
      const k = KIND[kind]; if (k == null) return; let x = a, y = b || 0;
      if (k === 0) { x = SONGS.indexOf(a); if (x < 0) return; S.fill(0, 24, 40); S.fill(127, 48, 64); S.fill(0, 72, 88); }
      else if (k === 1) y = (b & 31) | (NAMES[c] == null ? 15 : NAMES[c]) << 5 | (d & 127) << 10 | (e & 127) << 17;
      else if (k === 3) { for (const h of [96, 99]) if (S[h] >= a && S[h] <= b) S[h + 1] = 0; }
      else if (k === 4) S[a] = b; else if (k === 6) S[24 + a] = b;
      else if (k === 5) { y = b << 8 | c; if (b === 7) S[48 + a] = c; else if (b === 1) S[72 + a] = c; }
      else if (k === 7) { S[96 + 3 * (a & 1)] = a; S[97 + 3 * (a & 1)] = c ? b : 0; }
      const w = I[0], j = (w % RING) * 4; F[j] = T0 + t; F[j + 1] = k; F[j + 2] = x; F[j + 3] = y; Atomics.store(I, 0, w + 1);
    };
  };
})(typeof self !== 'undefined' ? self : globalThis);
