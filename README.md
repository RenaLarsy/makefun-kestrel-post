# Kestrel Post — First Light Mail Run

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/RenaLarsy/makefun-kestrel-post/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/RenaLarsy/makefun-kestrel-post/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

A complete flight game in plain static files: fly the mail plane *Kestrel*
over a bright, waking archipelago at first light. Software 3D on a 2D
canvas — no libraries, no network, no build step, no image or audio assets.
Open `game/index.html` through any static server and fly.

## The jobs

Pick one on the title screen (keys **1–4** or click a card, **ENTER** to
fly, **TAB** to choose a refit — long-range tank, slick prop, or reinforced
hull):

1. **Ring Run** — thread eight gold rings in order around the islands,
   against a 3:20 par. Dead-centre passes and fast splits score more;
   split popups call every gate.
2. **Mail Drop** — drop parachute crates (**SPACE**) onto three painted
   pads (Dawnwick green, lighthouse point, south farm). Low-and-slow
   releases and bullseyes score best; the gusting dawn westerly drifts
   your crate, so aim upwind — the HUD wind readout tells you how much.
3. **Dawn Rescue** — find the stranded boat's red flare east over the sea,
   circle her low twice to mark the position, then land back on runway 09
   before the tank runs dry. Fuel is the clock.
4. **Free Flight** — the whole archipelago, no clock. Buzz six landmarks,
   ride the thermals, grease a landing.

Every flight ends with a postcard debrief: medal stamp, mission score,
flight time, best landing (sink rate, centreline offset), hull and fuel
remaining, feats earned, and the refit bench for the next job.

## Flying her

| Keys | What |
| --- | --- |
| ↑ ↓ or W S | pitch (pull ↓ to climb, push ↑ to descend) |
| ← → or A D | bank — bank is what turns her |
| R / F (or Shift / Ctrl) | throttle up / down |
| SPACE | drop mail crate |
| G | landing gear |
| C | chase / cockpit camera |
| M | mouse steering on/off |
| TAB | cycle refit (title & debrief) |
| P | pause |
| H | help |
| ENTER | start / finish to debrief |
| ESC | pause / back to title |

Touch buttons appear on coarse-pointer devices. Sound (engine, wind,
chimes, stall horn) is synthesized with WebAudio and starts on your first
key press or click.

The flight model rewards discipline: lift fades and she stalls below
45 kt, turns are coordinated from bank with load factor, ground effect
cushions the flare, thermals over sunlit slopes give free lift (watch the
rising rings and the THERMAL readout), the PAPI lights beside runway 09
show your glidepath (two white, two red is on profile), and touchdown
grading reads sink rate, centreline, speed and alignment — GREASER to
ARRIVAL. Hard arrivals, belly landings, hillside scrapes and ditching all
cost hull — or the aeroplane. A dashed route ribbon and the minimap always
show where the next job waits.

Instruments are lit in both views: airspeed/altitude tapes, compass strip,
artificial horizon, throttle/fuel/hull gauges, wind and thermal readouts,
warning lamps and an archipelago minimap in chase view; round steam
gauges, a moving yoke, throttle quadrant, compass ball and a mail sack in
the cockpit.

## The world

Heightfield islands with beaches, pine forest, wheat fields and pasture; a
village with lit windows and a church spire; a red-and-white lighthouse
with a rotating beam; a snow-capped peak; the home strip with threshold
keys, touchdown bars, runway numbers, edge lights, live PAPI, windsock,
hangar and tower; gulls over the harbour, sun glitter on the sea and dawn
clouds. Everything is generated deterministically in code.

## Source layout (`game/src/`)

One clear job per file, named for what it does:

- `main.js` — game loop and state machine (title → fly → debrief)
- `math-camera.js` — vectors, pinhole camera, dawn fog, colour helpers
- `world-archipelago.js` — islands, airfield, village, thermals, wind
- `flight-model.js` — throttle, lift/stall, banked turns, landing grades
- `missions-jobs.js` — Ring Run / Mail Drop / Dawn Rescue / Free Flight
- `renderer-dawn.js` — depth-sorted polygon painter, sky, sea, rings, pads
- `aircraft-chase-model.js` — the mail plane in chase view, prop blurred
- `hud-instruments.js` — tapes, compass, horizon, gauges, minimap, popups
- `cockpit-panel.js` — steam gauges, yoke, throttle quadrant, mail sack
- `title-debrief-screens.js` — job cards, refit bench, postcard debrief
- `input-touch-mouse.js` — keyboard, mouse steering, touch buttons
- `sound-synth.js` — synthesized engine, wind and one-shot sounds
- `screenshot-scenes.js` — deterministic `?shot=cover|cockpit|drop|debrief`
  scenes that pose the real game for the entry screenshots

`main.ts` at the repository root hands the entry in: it copies `game/` and
`screenshots/` to `/output` (or `$MAKEFUN_OUTPUT_DIR`) and writes
`dossier.json` with the vendored make.fun library in `vendor/`.

## Run it

```sh
python3 -m http.server -d game 8080   # then open http://localhost:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the dossier
```
