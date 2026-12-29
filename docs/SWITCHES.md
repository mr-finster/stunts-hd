# Address switches

The page reads a number of switches from its address. Add them after a `?` at the end of the
address, for example `…/stunts/?perf`. To use more than one, join them with `&`:
`…/stunts/?perf&noshadow`. A switch that takes a value is written `name=value`, for example
`?vol=0.3`. Reload the page after changing the address.

These switches are there for testing and for tracking down problems. They are not settings: none is
promised to stay, and any may change or go without notice. What most players want is in the game's
own menus and in the Effects menu.

Some notes on reading the tables:

- "HD view" means the normal picture. `?classic` and `?lowres` replace it, and most of the picture
  switches below do nothing with them.
- "Baked light" is a shelved lighting mode: it is only there with `?light`, and only once turned on
  with the L key.
- The "Where" column names the file that reads the switch.

## Look and quality

| Switch | Values | What it does | Where |
| --- | --- | --- | --- |
| `classic` | none | Draws the original's look in high resolution: its drawing order, flat colours and view distance. Not widescreen, and no Effects menu. | main.js |
| `lowres` | none | Turns the high-resolution 3D view off altogether: the game's own 320x200 picture, as in 1990. | main.js |
| `realistic` | none | The "realistic" look in place of the default original colours: lighting, textures, glossy cars and haze. | hires-view.js |
| `narrow` | none | Keeps the 3D view, the main menu, the car showroom, the Options, the score screens and the opponents' page at 4:3 instead of as wide as the window. | main.js |
| `dash` | `curve` (default), `flat` | How the dashboard is carried out to the sides in widescreen. `curve` paints the cockpit on in the game's own dots: the dash finished, then a door; `flat` is the older flat colours. | main.js |
| `full` | none | Draws the 3D view at every pixel of the screen, always, with no automatic lowering when the computer falls behind. Same as Full resolution in the Effects menu, which it locks on. With `realistic` it also turns on the `ao` pass. | main.js, fx.js, hires-view.js |
| `lite` | none | For slow graphics chips: the 3D view is held to about 0.6 million pixels (normally about 5.2 million, more on a strong chip), with no reflections, in water or on roads. | main.js, hires-view.js |
| `grass` | none | Turns grass on: an experiment, no longer in the Effects menu. | hires-view.js |
| `ao` | none | Adds soft shading in corners and creases (ambient occlusion). Only with `realistic`. Off by default: it costs a pass over the whole picture each frame. | hires-view.js |
| `aor` | a number, default `16` | The reach of the corner shading used by the baked light. | hires-view.js |
| `light` | none | Brings back the shelved baked light: the L key then switches lighting between Classic and Realistic. | main.js |
| `hour` | `original`, `day`, `sunset`, `dusk`, `night` | The light by the hour in a race. Same as Ray tracing in the Effects menu, which it locks. `original`: Off there, the plain HD look in the game's own light. The others light every face by the sun and by the sky's own colour on its side, all by formula, with one still map of the whole track's shadows, and mirror the sky itself in water at every pixel. At dusk and at night also stars, lit windows with a little light before them, and the car's headlights, which stop at walls; at night a pale light with its own shadows (no moon is seen in the sky). Only with the default look (not with `realistic`, `light`, `fullshader`, `carsh`, `shpack` or `zslice=0`). | hires-light.js |
| `weather` | `clear`, `cloudy`, `rain`, `fog`, `snow`, `storm` | The weather in a race and on the track screen, beside `hour` (with `original`, Ray tracing Off: by midday's light; chosen in the Effects menu, the one switches the other: Off clears the weather, and a weather with Off brings Midday). Same as Weather in the Effects menu, which it locks. Cloudy: a pale even sky full of large clouds, faint shadows. Roads mirror a little of the sky, of what stands on them and faintly of what stands far off, at every hour and in every weather. Rain: wet roads that mirror much more of it; thin streaks, rings where drops fall. Fog: on the ground, thinning upwards, clear round you. Snow: white land, ploughed roads, flakes. Storm: rain, dark clouds and lightning now and then. Looks only: the car drives as it always does. What the road mirrors of things goes with Road reflections in the Effects menu. Nothing falls, splashes or lies wet inside a covered tunnel, nor falls under a bridge or raised road. Only where `hour` works. | hires-weather.js |
| `each` | `same`, `surprise`, `pass` | What each new race gets. Same as Each race in the Effects menu, which it locks. `same`: the hour and weather chosen. `surprise`: another hour and other weather every time. `pass`: an hour on with every race (midday, sunset, dusk, night, and round again), the weather as chosen. A restart of the same race and its replay keep theirs. `hour` and `weather` above still fix theirs. | hires-surprise.js, fx.js |
| `moon` | `1`, `2`, `3` | At night (the switch above, or the Effects menu): how strong the moonlight is. Without it, `2`. | hires-light.js |
| `sunel` | degrees, default `30` | How high the sun stands while the baked light is on in a race. Lower gives longer shadows. | hires-view.js |
| `carsh` | `crisp`, `map` | How the cars' shadows are made in a race. `crisp`: each car has its own sharp shadow map (default). `map`: the sun's map, like the scenery (default with `realistic`). | hires-view.js |
| `noslope` | none | Hills are no longer lightened or darkened by their angle to the sun, as in the original. | hires-view.js |
| `nodepth` | none | Turns off the fading of far scenery towards the horizon's colour. | hires-view.js |
| `hdsky` | none | Uses high-definition horizon panoramas where there are any. Off by default: they are made from the game's files and are not on the site. | hires-view.js |
| `smoothsky` | none | Enlarges the horizon's pictures with a smoothing filter (Scale2x) so diagonals are smooth instead of blocky. | hires-view.js |
| `skystrip` | none | Draws the horizon as a flat strip across the screen, the way the original does. | hires-view.js |
| `tod` | `dusk`, `night` | A mock-up of other times of day: a colour tint over the 3D view and matching sky colours, and headlights at night. | main.js, hires-view.js |
| `reflall` | none | Makes water a full mirror at every angle, instead of reflecting mostly at shallow angles. | hires-view.js |
| `pv` | three numbers: `tilt,shift,zoom`, default `0.19,-0.1,0.96` | Tries another camera framing for the track preview. | hires-view.js |
| `nohud` | none | Hides the page's race display (the clock, the speed, revs and gear, the track's name and the keys, in the screen's corners). | main.js |
| `pagehud` | none | Shows an older speed and gear readout drawn by the page while driving without the dashboard. It lies over the new race display: add `nohud`. | qol.js |

## Performance testing

| Switch | Values | What it does | Where |
| --- | --- | --- | --- |
| `perf` | none | Shows the performance readout from the start: frames a second, the slowest frame, the game's own frame rate and the 3D view's size. Meant for phones, which have no key for it. See below for its log and speed test. It stays on for later visits until its Close button or its key. | qol.js |
| `fps120` | none | On screens faster than 100 Hz the page draws every refresh while the computer keeps up, else every other one. This always draws them all. | main.js |
| `noshadow` | none | Turns shadows off and locks them off in the Effects menu. | hires-view.js, fx.js |
| `norefl` | none | Turns the reflections in water and on roads off and locks both switches (Road reflections, Water reflections) off in the Effects menu. | hires-view.js, fx.js |
| `flat` | none | One plain material for everything, to measure what the rest of the picture costs. Its colours come out wrong, and shadow maps are still drawn: add `noshadow` for a true measure. | hires-view.js |
| `noclouds3d` | none | The game's own flat clouds in races, in place of the solid ones with depth (`stunts/hires-clouds.js`). The Effects menu's "Clouds with depth" does the same without a reload; the switch locks it off there. | hires-view.js, fx.js |
| `zslice` | a whole number; `?zslice` alone means `4` | How the HD view sorts near from far. Default (no switch): one plain depth range. `zslice=K`: the view drawn in K depth ranges, farthest first. **`zslice=0` is the old path**: the logarithmic depth written for every pixel, as before the default changed. | hires-view.js |
| `fullshader` | none | **Old path.** Draws the HD view with the renderer's standard, film-grade material, patched, as up to 1.5.24, instead of the original look's own short shader. The picture should be the same: for comparing, or if something looks wrong. | hires-view.js, hires-material.js |
| `shpack` | none | **Old path.** Shadow maps in the old format (colour pictures of packed depths, four lookups a map) instead of depth textures the graphics chip compares itself. | hires-view.js |
| `shevery` | none | **Old path.** Every shadow map is redrawn every frame, instead of skipping redraws. | hires-view.js |
| `holdcalc` | milliseconds, default `0` (off) | Keeps the "Calculating Opponent Time" box on screen that long, so it can be looked at. A fast computer finishes before it is seen. | main.js (passed to worker.js) |

### The performance box, its log and the speed test

The box shows with `?perf` or the key left of 1. It has two buttons, for a phone or a mouse; the keys do the same:

- **Shift and that key, or "Save log"**: saves the last 9,000 refreshes (150 seconds at 60 Hz, 75 at 120, 37 at 240) as a file (`stunts-perf-….json`, format version 2). In it, for
  every picture: the page's time, the graphics chip's time (where the browser has a clock for it: Chrome on most computers) for each
  part by name (each shadow map, the headlights' depth picture, the mirror picture of the water or of the roads, the two small passes for far things on a
  road, sky, scene; one picture in 33 with the scene and the sky taken apart: clouds, rain or snow, smoke, cars, stars),
  the page's time for the race display, how much of its thread's time the sound card takes, and how evenly the motion went on. Also every
  setting of the Effects menu as chosen and as it really ran, each change with its time, what was not as chosen and why (the
  address, or switched off by itself); saved from a menu, also as it was in the race before it; and of the track its scenery, number of pieces and squares of water, and where the camera was in each picture (the way driven
  could be drawn from that). Nothing about the player: no names, no track's name, no text typed; of the address only the switches.
- **Alt and that key, or "Speed test"**: says what each setting costs. In a race, stopped at a view worth testing, it switches
  every setting in turn to the other state and back, every hour and weather, and what a wet
  road mirrors of far things, in several short rounds, for about a minute (a slow computer takes a little longer). Hands off meanwhile; Esc or Stop ends it. So does the race going on or another view (a gamepad). Everything is put back as it was and nothing of it is
  kept in the browser. Then the log is saved by itself, with a table: each setting's milliseconds a picture on the chip and on the page, its
  share, and how sure that is. Without a graphics clock (Safari, Firefox) it measures the time to finish a picture instead. What
  only shows while driving or in a crash (dust, explosions) it cannot try, nor what needs a reload or draws only now and then (the race display):
  compare drives for those. The log names each with its reason.

`node stunts/tools/perflog.mjs <file>` prints a log in plain words, older ones too: settings, changes, the speed test's table by
cost, the parts by cost, the drive split by what ran (rain against clear, say), and the worst moments.

## Diagnosing picture problems

| Switch | Values | What it does | Where |
| --- | --- | --- | --- |
| `debug` | none | Keeps the original renderer's picture and shows it half see-through over the high-resolution one, to compare the two. | main.js (passed to worker.js, hires-capture.js) |
| `centroid` | none | Changes where in a pixel the logarithmic depth is measured, for a fault that showed as short dashes at the horizon. Only matters together with `zslice=0`. | hires-view.js |
| `nb` | a number, default `1.2` | How far shadow maps are offset along a surface's facing direction. Changes how tightly shadows touch what casts them. | hires-view.js |
| `gidebug` | `1`, `2` or `3` | Shows the baked light's own data in place of the picture: `1` its shading, `2` its bounced colour, `3` its fourth channel. | hires-view.js |
| `gapviz` | none | Paints the sky magenta and leaves the horizon's pictures out, to show what is visible through a gap in the scenery. Used by `tools/gaps.py`. | hires-view.js |
| `nocull` | none | Draws both sides of every surface (no back-face culling). | hires-view.js |
| `nosec` | none | Applies the "is it facing the camera" test everywhere, ignoring the per-shape exceptions. | hires-view.js |
| `flipcull` | none | Reverses which side of a surface counts as facing the camera. | hires-view.js |

## Sound and input

| Switch | Values | What it does | Where |
| --- | --- | --- | --- |
| `noload` | none | Starts the game at once, without the loading screen; the shaders are made behind the title and in the menus, as before v1.5.25. | main.js |
| `nosound` | none | Starts the game with no sound at all. | main.js |
| `adlib` | none | The original AdLib (Sound Blaster FM) sound in place of the new sound card. Same as New sound card switched off in the Effects menu, which it locks. Wins over `mt32`. | main.js |
| `mt32` | none | Roland MT-32 music and sounds in place of the sound card's: the game's own MT-32 driver, played by an MT-32 emulator. Same as MT-32 music in the Effects menu, which shows once the ROMs are kept. Needs your own two MT-32 ROM files, dropped on the game's page once (they are kept in the browser), and the MT-32 files in your copy of the game. Without them: the sound card as usual (with the ROMs kept but the game's files missing, the Effects menu's row says why). | index.html, main.js |
| `pcspeaker` | none | The game's PC speaker driver instead of the sound card's. The speaker is not played, so there is no sound. `nosound` wins if both are given. | main.js |
| `vol` | `0.1` to `1` | Sets the sound volume at the start, in place of the volume remembered from last time. | main.js, qol.js |
| `nomouse` | none | Tells the game no mouse is connected. | main.js |

## Other

| Switch | Values | What it does | Where |
| --- | --- | --- | --- |
| `setup` | none | Shows the welcome screen again and asks for your copy of the game afresh, ignoring the copy kept in this browser. The switch removes itself from the address afterwards. | index.html |
| `welcome` | none | Desktop app only: shows the welcome screen even when you chose to skip it. The app's Welcome Screen menu uses this. | index.html |

## Old-path fallbacks

These bring back how things worked before recent changes to the defaults. Use them to
check whether a new picture or speed problem comes from one of those changes:

- `zslice=0`: the old logarithmic depth.
- `shpack`: the old shadow map format.
- `fullshader`: the old, long surface shader.
- `shevery`: shadow maps redrawn every frame.

## Not sure

- `dash=open`, `dash=tex`, `dash=both`, `dash=hood`: ways of continuing the cockpit that were tried before `curve`, still there
  to look at (a comment in main.js, where `DM` is compared, says what each does).
- `eye=`, `eyeat=`: the distance between the eyes in 3D for glasses, and the distance it is right for (hires-view.js, `STEREO_AT`).
- `full` on a phone: a comment in main.js (around line 133) says it also lifts a phone's lower
  drawing limits. It does: pictures sharper than the phone's normal size, every refresh drawn, and
  the larger shadow map for the track.
