# How Stunts HD was made

## The approach

**Recompiled: the game.** Stunts' own code is never rewritten. When you open your copy, the game's `GAME.EXE` is
decoded and translated, instruction by instruction, into JavaScript in your browser (`stunts/translate.js`,
`x86dec.js`, `exefile.js`). A small map (`map.json`) supplies only names and places, built from the Restunts project's
disassembly. The handling, opponents, replays and crashes are the original's because the code is the original's.

**Reimplemented: the PC around it.** The translated game runs on a small emulated PC written for this project: DOS
file and memory services, the BIOS, VGA mode 13h, the PIT timer, the keyboard controller and an AdLib (OPL2) synth
(`stunts/cpu.js`, `dos.js`, `drv86.js`, `opl-worklet.js`). The game runs in a worker.

**Redrawn: the picture.** The game still draws its own 320x200 frame. Each frame, `hires-capture.js` records what the
original renderer was asked to draw (shapes, places, cameras), and `hires-view.js` draws the same scene again in
real 3D with three.js: at display resolution, widescreen, interpolated between the game's frames, with shadows.
Press <kbd>H</kbd> for the original picture at any time.

## How it's checked against the original

- **The translation:** the JavaScript made from your `GAME.EXE` must match a checksum of the known-good translation
  before it runs, so a different or modified program is turned away rather than run wrongly. During development
  `stunts/tools/align.js` lines the decoder up against the Restunts disassembly instruction by instruction, and
  `mapcheck.py` reports anything the map has to supply beyond your own executable.
- **The game's behaviour:** it is the game's own code, so physics and AI aren't re-created and can't drift. The replay
  that ships with the game plays back on it as recorded.
- **The HD picture:** a debug mode (`?debug`) draws the original renderer's picture half-transparent over the HD one,
  so any place the redraw disagrees with the game shows at once.
- **Play-testing:** `stunts/tools/qa.mjs` drives the real page in headless Chrome. Scripted races, menu flows, replays
  and camera changes are run and screenshotted, often rapid bursts of frames to catch one-frame glitches. Before/after
  comparisons are made against older builds checked out side by side.
- **Geometry:** `stunts/tools/gaps.py` looks at every track from many low viewpoints, finding cracks and holes where the
  sky shows through the HD models.

## Working with AI

Stunts HD was made with the help of AI coding tools (Claude Code). In practice:

- **The AI wrote and changed the code**, and did most of the investigation: reading the translated game, finding where
  a bug came from, measuring before changing anything.
- **Agents ran the headless tests**: driving races, menus and replays in headless Chrome, taking screenshots and frame
  bursts, timing frames, and comparing against older builds, so a fix was shown working rather than assumed.
- **Detailed commit messages and notes.** Each commit says what was wrong and why the fix works, and longer notes keep
  decisions and dead ends, so a new working session doesn't rediscover the same things.
- **A human did the QA and made the decisions**: playing the builds, spotting what looked or felt wrong, choosing what
  ships and what is shelved, and approving every public release.

Some experiments were tried and dropped this way. Ray-traced sun shadows and a baked time-of-day lighting mode both
worked, but cost too much frame rate in the browser and were left out. The time of day there is now is worked out by
formula instead (`hires-light.js`).

## Problems worth knowing about

| Symptom | Cause | Fix |
| --- | --- | --- |
| More Tracks crashed with a big track pack | The game counts its file list in a signed byte: over 127 names overflowed it | Wildcard file searches return at most 127 names |
| Racing the same track again after picking another car: a black scene and giant polygons | The HD world was rebuilt only when the track's layout changed, but a car change reloads the track's shapes elsewhere in memory | The world is rebuilt at every race start |
| In the in-car view, the road under the car vanished on banked corners | The HD view copied only the polygons the game drew, and the game drops those right at its camera | The in-car view always draws whole pieces, and keeps the camera clear of the road |
| Clouds multiplied, and drifted in the in-car view | Each cloud's place was worked out undoing only the camera's pitch, not its roll, so a leaning camera put clouds in new places | The camera's whole rotation is undone, and a remembered cloud the game no longer draws is dropped |
| You could see into cars through the edges of their windows | Pushing the dark grey under-body faces inward (to stop them cutting through panels) also caught the windows | Only faces low on the car are pushed |
| Tyre marks darker where they overlapped | Each overlapping mark darkened the ground again | A stencil darkens each pixel once |
| One-frame flashes when switching modes or leaving a race | Layers decided from different moments: the game's last 3D picture kept a few frames | The HUD and side fills follow the frame actually on screen |

## The other versions

`map.json` fits Stunts 1.1 only, because it comes from a disassembly of that program. The three other DOS releases
(Stunts 1.0 of October 1990, 4D Sports Driving of December 1990 and of February 1991) are the same game compiled at
other times, with parts written differently. Rather than disassemble each by hand, `tools/mapxfer.js` carries the 1.1
map over:

- Every 1.1 procedure is read as its instructions with the numbers left out, and looked for in the other program.
  Found whole, its lines move over one for one. Found in part, it is lined up instruction by instruction, and what
  the other version adds is decoded and kept as it stands.
- Calls settle what the instructions alone cannot: a procedure nothing else matches is placed by who calls it.
- Data symbols are placed by the numbers in matched instructions, not by a shift: they move one by one between
  versions.
- The game's records (a car's state, the game's state) are laid out again for each version from the same evidence,
  and the page reads them through that layout (`StuntsOff`), not by 1.1's numbers.
- A version is offered only if its map is whole (`tools/vermaps.js`): every procedure the page uses is found, or is on
  a short list of what that version really lacks, each with its reason.

| Found on the way | Cause |
| --- | --- |
| Feb 1991 stopped at the high-score name | One segment goes by two values there; only one was named |
| Dec 1990's replays opened with the in-car camera | One of the page's own changed lines was not lined up: two padding bytes in 1.1, none there |
| Dec 1990 would have stopped on some track pieces | A jump table read 11 entries short |
| Stunts 1.0's own picture was torn | A table of line slopes is twice as long there and was carried at 1.1's length |
| Stunts 1.0 drew nothing after four shapes | Three instructions of its own before a procedure's start were skipped, so the polygon list was never emptied |

How they are checked: the same scripted sessions on 1.1 and on each version, pictures side by side; each version's
own sample replay played to the finish; and for 1.1, as before, every frame against DOS. There are no DOS recordings
for the other versions yet, so "plays its own replay to the finish" is the strongest claim made for them.

## Where to look in the code

| Path | What it does |
| --- | --- |
| `stunts/translate.js`, `x86dec.js`, `exefile.js` | decode `GAME.EXE` and translate it to JavaScript |
| `stunts/tools/mkmap.py`, `asm2js.py` | build `map.json` from the Restunts disassembly; the same translation offline |
| `stunts/cpu.js`, `dos.js`, `drv86.js`, `worker.js` | the emulated PC; the game runs in a worker |
| `stunts/opl-worklet.js` | OPL2 FM synthesis |
| `stunts/scorefeed.js`, `card-worklet.js` | the sound card played by default: the notes, engine and effects as the game's own sequencer gives them, one step before its AdLib driver, and the instruments that play them, made in code |
| `stunts/hires-capture.js` | records, each game frame, what the original renderer would draw |
| `stunts/hires-view.js` | the HD redraw: models, shadows, interpolation, widescreen, clouds, tyre marks |
| `stunts/hires-light.js` | the light by the hour, worked out by formula, no texture read for it; written into the view's shaders only while an hour is chosen |
| `stunts/hires-weather.js` | the weather on top of that light: its own colours for each hour, a few sums added to the light's shader texts once, as the page loads, and one instanced draw for all that falls |
| `stunts/hires-surprise.js` | each race its own: another hour and weather for each race, or a day that passes, with every shader a race may need made one at a time while the menus are up |
| `stunts/hires-detail.js`, `hires-detail-a.js` to `-d.js` | the detailed models: recipes that add parts to the game's own shapes as the HD view reads them |
| `stunts/hires-edge.js` | the painted line along the roads' edges: a flat strip that follows the outline of each piece's own road faces, by one formula for all pieces, part of the detailed models; far off it melts into the road |
| `stunts/main.js` | puts the layers together each frame; HUD; keys |
| `stunts/qol.js`, `setup.js` | ghost car, track sharing, settings, the welcome screen |
| `stunts/ui.js`, `fx.js` | the look of the page's own menus and panels (the drawing kit), the Effects menu |
| `stunts/controls.js` | the list of the controls, for the keyboard or the gamepad in use |
| `stunts/racehud.js` | the race display: the clock, the speed, revs and gear, the keys |
| `stunts/cockpit.js` | the dashboard in widescreen: the cockpit painted on beside the game's picture |
| `stunts/wide.js` | the title, the main menu and the car showroom in widescreen: the red car, the fire, the landscape and the curtains carried on beside the game's own pictures |
| `stunts/arrow.js` | the game's own mouse arrow, on a layer of its own over the whole window |
| `stunts/lgffb.js`, `carfeel.js` | Logitech wheels with force feedback; what the car feels, read each tick, for them and a gamepad's rumble |
| `stunts/perflog.js`, `tools/perflog.mjs` | the performance log and the speed test; prints a log in plain words |
| `stunts/tools/qa.mjs`, `gaps.py` | headless play-testing; geometry gap checking |
| `desktop/` | the desktop app (Electron) |
