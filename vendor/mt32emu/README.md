# mt32emu (Munt) for Stunts HD

`mt32emu.wasm` is the mt32emu library from the Munt project, version 2.8.4 (tag `munt_2_8_3`, commit 376a76f of
https://github.com/munt/munt), built unmodified for WebAssembly, with the few plain calls in `mt32glue.c` linked in.
It emulates the Roland MT-32. It contains no ROM data: the player supplies their own `MT32_CONTROL.ROM` and
`MT32_PCM.ROM`.

Licence: mt32emu is free software under the GNU Lesser General Public License, version 2.1 or later
(`COPYING.LESSER.txt`). Its source is at the address above. `mt32glue.c` is part of Stunts HD (MIT). The library is
kept as this separate file so it can be rebuilt or replaced: Stunts HD loads it by name (`stunts/mt32-worklet.js`).

## Building it again

With the Emscripten SDK active (`source emsdk_env.sh`; built with 7.0.5):

    git clone --depth 1 --branch munt_2_8_3 https://github.com/munt/munt.git
    mkdir build && cd build
    emcmake cmake ../munt/mt32emu -DCMAKE_BUILD_TYPE=Release -Dlibmt32emu_SHARED=OFF \
      -Dlibmt32emu_C_INTERFACE=ON -Dlibmt32emu_CPP_INTERFACE=OFF -Dlibmt32emu_WITH_INTERNAL_RESAMPLER=ON
    emmake make -j8
    emcc -O2 -c ../mt32glue.c -Iinclude -o mt32glue.o
    em++ -O2 mt32glue.o libmt32emu.a -o mt32emu.wasm --no-entry -s STANDALONE_WASM=1 \
      -s ALLOW_MEMORY_GROWTH=1 -s INITIAL_MEMORY=16MB

The calls it exports: `mt_alloc`, `mt_free`, `mt_rom` (a ROM's bytes, either one), `mt_open` (the output's sample
rate; 0 when ready), `mt_msg` (a channel message), `mt_sysex`, `mt_render` (frames of left, right floats).
