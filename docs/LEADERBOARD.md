# Verified leaderboard: a proposal

Status: a proposal only (issue 18, idea 5). Nothing here is built.

## The idea

A lap time is only worth listing if the lap was really driven. Stunts HD can prove that, because it runs the original
program: a replay file is the list of the keys held on each game frame, and playing it back through the game's own
code gives the same race every time. So a time goes on the board only after its replay has been played back by the
real game code and finished the track in that time.

What a player gets: a board per track, a time that nobody can type in, and the fastest lap as a ghost to race.

## How a time is checked

`stunts/tools/repcheck.js` already does the work: it starts the game headless, loads a replay, sets up the race and
steps the game frame by frame. Measured here: the game's sample replay (1798 frames, a 90-second lap) plays back in
about 1.6 seconds in Node, start-up included.

A submission is a replay file and nothing else: the track, the car and one byte of keys per game frame (the sample
replay is 3.6 KB; a 2-minute lap is about 4 KB). The checker:

1. Reads the header: track, car, the number of frames.
2. Refuses what it will not list: a track or car it does not hold, a replay over a length limit, a file that is not
   a replay.
3. Plays it back and reads from the game's own state: finished or not, the time, the penalty time.
4. Lists track, car, time, the player's chosen name and the replay itself.

The time is the game's, never the player's claim. To settle before building: what the replay of a rewound or
continued run (the page's rewind, the game's own Continue Driving) contains, and whether such a run should be
listed at all. The page already keeps them out of the ghost; I have not checked what the checker sees for one.

## The hard part: where the checker runs

The checker needs the game's program and data files, and this project ships none of the game. Three ways round that:

| | How | For | Against |
| --- | --- | --- | --- |
| A. Owner's checker | A small server of the owner's holds the owner's own copy and checks every submission | Simple, one source of truth, 1.6 s a replay | A server to run and pay for; the game's files sit on it (never served, but there) |
| B. Players check each other | A submission is listed as unchecked; other players' browsers, which already hold the game, replay it in the background and vote | No game files on any server; no compute cost | Slow to confirm on a quiet board; needs several independent voters; more to build |
| C. Check on submit, in the browser, signed | The player's own browser checks and signs the result | Cheapest | Proves nothing: the browser is the player's to change |

Recommendation: A to start, with the checker as a queue worker rather than part of the request (a submission is
accepted, queued, and listed when checked). B can be added later as a second opinion. C is not worth building.

## What it needs

- **Storage**: a table of entries and the replay files. A replay is a few KB; ten thousand are tens of MB.
- **The site's side**: one endpoint to submit, one to read a board. The site is on Cloudflare Pages, which has
  functions and small databases; the checker itself needs Node and a few hundred MB of memory for a second or two, so
  it runs elsewhere (a small always-on machine, or a job that wakes on a queue).
- **In the page**: a Submit button on the result screen, a board in the track menu, and "race the best" as a ghost.
  The ghost needs positions, not keys: the checker can save them while it plays the replay back.
- **Tracks**: a board per track, keyed by the track file's checksum. The tracks that come with the game first;
  ZakStunts' monthly tracks would be the obvious second step, with their agreement.
- **Versions**: Stunts 1.1 only at first. The other versions drive differently and their replays are not
  interchangeable; each would need its own boards.
- **Cars**: the game's eleven. An added car changes the physics, so it is refused unless the checker holds that car.

## Abuse and limits

- **Typed-in times**: impossible, see above.
- **Tool-assisted laps** (keys written by a program, slowed-down play): the checker cannot tell them from a driven
  lap, and neither can anyone else's. The honest label is "verified against the original game", not "driven live".
- **Flooding**: a size and length limit per replay, a rate limit per address, and a queue that drops what it cannot
  check in time.
- **Names**: free text is a moderation job. Short names, a word filter, and a way to remove an entry.
- **Known replay oddities**: a small number of old replays play differently depending on what was left on the stack
  (see the SPADJ note in `repcheck.js`). The checker should play each submission both ways and refuse one that
  finishes only one way.

## Costs, roughly

- Checker compute: about 2 seconds a submission. A thousand submissions a day is half an hour of one core.
- Hosting: the endpoints and database fit a free tier at this size; the checker is the only part that needs a
  machine.
- Building it: the checker wrapper and queue are small, because the replay playback exists. The page's board,
  submit flow and ghost download are the larger part.

## Open questions

1. Is a server holding the owner's copy of the game acceptable (A), or must it be B from the start?
2. Accounts, or a name typed with each submission?
3. Which tracks first: the ones that come with the game, or ZakStunts' current track as well?
4. Should a listed replay be downloadable by anyone (it is the proof, and it is also the racing line)?
