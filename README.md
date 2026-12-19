# Kestrel Post — a dawn mail run

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/RenaLarsy/makefun-kestrel-post/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/RenaLarsy/makefun-kestrel-post/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

A complete flight game in plain static files: fly the mail plane *Kestrel*
over a waking archipelago at sunrise. Software 3D on a 2D canvas — no
libraries, no network, no build step. Open `game/index.html` through any
static server and fly.

## The jobs

Pick one on the title screen (keys **1–4** or click a card, **ENTER** to fly):

1. **Ring Run** — thread eight glowing rings in order around the islands,
   against a 3:20 par. Dead-centre passes and fast splits score more.
2. **Mail Drop** — drop parachute crates (**SPACE**) onto three painted pads
   (village green, lighthouse point, south farm). Low-and-slow releases and
   bullseyes score best; the dawn westerly drifts your crate, so aim upwind.
3. **Dawn Rescue** — find the stranded boat's red flare east over the sea,
   circle her low twice to mark the position, then land back on runway 09/27
   before the tank runs dry. Fuel is the clock.
4. **Free Flight** — the whole archipelago, no clock. Chase the sunrise,
   buzz the lighthouse, grease a landing.

Every flight ends with a debrief: grade stamp, flight time, best landing
(sink rate, centreline offset), hull remaining and mission score.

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
| P | pause |
| ENTER | start / restart / debrief |
| ESC | pause / back to title |

Touch buttons appear on coarse-pointer devices. Sound (engine, wind, chimes)
is synthesized with WebAudio and starts on your first key press or click.

The flight model rewards discipline: lift fades and she stalls if you hang
her on the prop, turns are coordinated from bank, ground effect cushions the
flare, the PAPI lights beside runway 09 show your glidepath (two white, two
red is on profile), and touchdown grading reads sink rate, centreline,
speed and alignment. Hard arrivals, belly landings, hillside scrapes and
ditching all cost hull — or the aeroplane.

Instruments are lit in both views: airspeed/altitude tapes, compass strip,
artificial horizon, throttle/fuel/hull gauges, warning lamps and an
archipelago minimap in chase view; round steam gauges, a moving yoke and a
throttle quadrant in the cockpit.

## The world

Heightfield islands with beaches, pine forest, crop fields and dirt lanes; a
village with lit windows and a church spire; a red-and-white lighthouse with
a rotating beam; a snow-capped peak; the home strip with threshold keys,
touchdown bars, edge lights, PAPI, windsock, hangar and tower; sun glitter
on the sea and dawn clouds. Everything is generated deterministically in
code — there are no image or audio assets.

## Source layout (`game/src/`)

One clear job per file, named for what it does:

- `main.js` — game loop and state machine (title → fly → debrief)
- `math3d.js` — vectors, attitude basis, pinhole camera, colour helpers
- `archipelago.js` — terrain heightfield, islands, airfield, village, boat
- `flight-model.js` — throttle, lift/stall, drag, turns, landing grades
- `missions.js` — Ring Run / Mail Drop / Dawn Rescue rules and scoring
- `aircraft-model.js` — the low-poly mail plane, posed per frame
- `renderer3d.js` — depth-sorted polygon painter, sky, sea, fog, rings
- `hud-instruments.js` — tapes, compass, horizon, gauges, minimap, lamps
- `cockpit-view.js` — instrument panel, round gauges, yoke, throttle quadrant
- `screens.js` — title mission cards, pause veil, debrief panel
- `input-controls.js` — keyboard, mouse steering, touch buttons
- `sound-engine.js` — synthesized engine, wind and one-shot sounds
- `screenshot-scenes.js` — deterministic `?shot=cover|cockpit|drop|landing`
  scenes that pose the real game for the entry screenshots

`main.ts` at the repository root hands the entry in: it copies `game/` and
`screenshots/` to `/output` (or `$MAKEFUN_OUTPUT_DIR`) and writes
`dossier.json` with the vendored make.fun library in `vendor/`.

## Run it

```sh
python3 -m http.server -d game 8080   # then open http://localhost:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the dossier
```
