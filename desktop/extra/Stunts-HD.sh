#!/bin/sh
# Starts Stunts HD on a Steam Deck (Game Mode or desktop mode): add this file to Steam. Steam loads its overlay into what it
# starts (LD_PRELOAD), and an app built on Electron can then show no window: taken out here. --no-sandbox has to be said
# from outside, before the app's helpers start.
cd "$(dirname "$(readlink -f "$0")")" || exit 1
unset LD_PRELOAD
exec ./stunts-hd --no-sandbox "$@"
