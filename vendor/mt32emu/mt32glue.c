/* Glue for Stunts HD (MIT): a few plain calls over the mt32emu library's C interface, for use from an AudioWorklet.
   The library itself (Munt's mt32emu, LGPL 2.1 or later) is linked in unmodified; see the build recipe beside the .wasm. */
#include <stdlib.h>
#include <mt32emu.h>
#define EXPORT(name) __attribute__((export_name(#name)))
static mt32emu_context ctx;
static const mt32emu_report_handler_i none = { 0 };
EXPORT(mt_alloc) void *mt_alloc(int n) { return malloc(n); }
EXPORT(mt_free) void mt_free(void *p) { free(p); }
/* (a ROM's bytes, either one; the library tells control from PCM itself; returns its code, under 0: not a known ROM) */
EXPORT(mt_rom) int mt_rom(const unsigned char *p, int n) {
  if (!ctx) ctx = mt32emu_create_context(none, 0);
  return mt32emu_add_rom_data(ctx, p, n, 0);
}
/* (after both ROMs: the output rate, then open; 0: ready) */
EXPORT(mt_open) int mt_open(double rate) {
  if (!ctx) return -100;
  mt32emu_set_stereo_output_samplerate(ctx, rate);
  return mt32emu_open_synth(ctx);
}
EXPORT(mt_msg) void mt_msg(unsigned int m) { mt32emu_play_msg(ctx, m); }
EXPORT(mt_sysex) void mt_sysex(const unsigned char *p, int n) { mt32emu_play_sysex(ctx, p, n); }
/* (frames of left, right floats) */
EXPORT(mt_render) void mt_render(float *out, int frames) { mt32emu_render_float(ctx, out, frames); }
