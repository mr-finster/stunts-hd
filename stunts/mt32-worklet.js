// The Roland MT-32 for the game's own MT-32 driver (MT15.DRV, run by drv86.js when the game starts with /smt; issue 13):
// the MIDI bytes the driver sends reach here through the ring the AdLib's register writes use (worker.js; a value of
// 10000h and up is a MIDI byte), each with the time it was sent, and are played by the mt32emu library (Munt, built
// for WebAssembly: ../vendor/mt32emu) with the player's own ROMs. The page hands over the library's bytes and the two
// ROMs (main.js); nothing sounds until the library has taken both.
'use strict';
const RING = 8192, LEN = { 8: 2, 9: 2, 10: 2, 11: 2, 12: 1, 13: 1, 14: 2 };
class StuntsMt32 extends AudioWorkletProcessor {
  constructor() {
    super();
    this.offset = null; this.lat = 0.07; this.vol = 0.22; this.rd = 0; this.x = null;
    this.run = 0; this.d = []; this.syx = null;
    this.port.onmessage = e => {
      const m = e.data;
      if (m.sab) { this.I = new Int32Array(m.sab, 0, 2); this.F = new Float64Array(m.sab, 512, RING * 2); this.rd = Atomics.load(this.I, 0); }
      if (m.offset != null) this.offset = m.offset;
      if (m.vol != null) this.vol = m.vol;
      if (m.wasm) try { this.open(m.wasm, m.roms); this.port.postMessage({ ready: true }); } catch (err) { this.x = null; this.port.postMessage({ error: String(err && err.message || err) }); }
    };
  }
  open(wasm, roms) {
    const mod = new WebAssembly.Module(wasm), imp = {}; let x = null;
    for (const i of WebAssembly.Module.imports(mod)) (imp[i.module] = imp[i.module] || {})[i.name] = () => 0;
    // (what the library prints, its display's text: taken as written, or its C library tries again for ever)
    if (imp.wasi_snapshot_preview1) imp.wasi_snapshot_preview1.fd_write = (fd, iov, n, pnum) => { const v = new DataView(x.memory.buffer); let tot = 0; for (let i = 0; i < n; i++) tot += v.getUint32(iov + i * 8 + 4, true); v.setUint32(pnum, tot, true); return 0; };
    x = new WebAssembly.Instance(mod, imp).exports; if (x._initialize) x._initialize();
    for (const rom of roms) { const p = x.mt_alloc(rom.length); new Uint8Array(x.memory.buffer).set(rom, p); const r = x.mt_rom(p, rom.length); x.mt_free(p); if (r < 0) throw new Error('not an MT-32 ROM the emulator knows (' + r + ')'); }
    const r = x.mt_open(sampleRate); if (r) throw new Error('the MT-32 emulator did not start (' + r + ')');
    this.buf = x.mt_alloc(128 * 8); this.sx = x.mt_alloc(2048); this.x = x;
  }
  // one byte of the driver's stream: a SysEx message whole, a channel message when its data is in (running status);
  // real-time bytes are dropped, and after the driver's stray FFh the data up to the next status byte
  byte(b) {
    const x = this.x;
    if (this.syx) {
      if (b === 0xF7) { this.syx.push(b); if (this.syx.length <= 2048) { new Uint8Array(x.memory.buffer).set(this.syx, this.sx); x.mt_sysex(this.sx, this.syx.length); } this.syx = null; }
      else if (b < 0x80) this.syx.push(b); else if (b < 0xF8) { this.syx = null; this.byte(b); }
      return;
    }
    if (b === 0xF0) { this.syx = [b]; return; }
    // (FFh: the driver's own, sent where a channel's status byte would stand when it has no channel to name. Whatever
    // data follows it belongs to no message: taken with the last status still running, the title began with a stuck
    // note at the top of the keyboard, a thin whistle for seven seconds. The other real-time bytes pass unnoticed)
    if (b === 0xFF || (b >= 0xF1 && b < 0xF8)) { this.run = 0; this.d = []; return; }
    if (b >= 0xF8) return;
    if (b & 0x80) { this.run = b; this.d = []; return; }
    const k = LEN[this.run >> 4]; if (!k) return;
    this.d.push(b);
    if (this.d.length === k) { x.mt_msg(this.run | this.d[0] << 8 | (this.d[1] || 0) << 16); this.d = []; }
  }
  process(_, outputs) {
    const out = outputs[0], L = out[0], R = out[1] || L, n = L.length;
    if (!this.F || !this.x) { for (const c of out) c.fill(0); if (this.I) this.rd = Atomics.load(this.I, 0); return true; }
    const F = this.F, wr = Atomics.load(this.I, 0);
    if (wr - this.rd > RING) this.rd = wr - RING;
    // (the bytes due by this block's end, 128 frames: under 3 ms; then the block's sound)
    const t = currentTime + n / sampleRate;
    while (this.rd < wr) {
      const j = (this.rd % RING) * 2;
      if (this.offset != null && (F[j] - this.offset) / 1000 + this.lat > t) break;
      const p = F[j + 1]; if (p >= 0x10000) this.byte(p & 0xFF); this.rd++;
    }
    const x = this.x, g = this.vol;   // (the page's volume, on the AdLib's scale: about as loud as the AdLib's music, well clear of clipping)
    for (let done = 0; done < n;) {
      const k = Math.min(128, n - done); x.mt_render(this.buf, k);
      const s = new Float32Array(x.memory.buffer, this.buf, k * 2);
      for (let i = 0; i < k; i++) { L[done + i] = Math.max(-1, Math.min(1, s[i * 2] * g)); if (R !== L) R[done + i] = Math.max(-1, Math.min(1, s[i * 2 + 1] * g)); }
      done += k;
    }
    return true;
  }
}
registerProcessor('stunts-mt32', StuntsMt32);
