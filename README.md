# Kestrel Post — Midday Meridian

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/RenaLarsy/makefun-kestrel-post/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/RenaLarsy/makefun-kestrel-post/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

A complete flight game in plain static files: fly the coral mail plane
*Kestrel KP-7* over a teal archipelago at bright midday. Software 3D on a 2D
canvas — no libraries, no network, no build step, no image or audio assets.
Open `game/index.html` through any static server and fly.

## What's new in Midday Meridian

- **Slipstream Chain** — thread a gold ring dead-centre and its tailwind
  grabs you: 4.5 s of boost, a streaking slipstream meter, and a chain
  multiplier that grows with every centred ring. Off-centre passes break it.
- **Survey Viewfinder** — a camera frame rides the HUD. Centre a landmark
  (lighthouse, snowcap, windmill, arch…) inside it and the frame locks
  green; press **X** to photograph it for points scaled by distance.
- A fresh midday palette — vivid teal sea, coral-and-cream aeroplane, gold
  rings — with the aircraft big in frame, runway 36 and the next ring dead
  ahead, and oversized lit speed/altitude tapes, compass strip and gauges.

## The jobs

Pick one on the title screen (keys **1–4** or click a card, **ENTER** to
fly, **TAB** to choose a refit — long-range tank, slick prop, or reinforced
hull):

1. **Slipstream Ring Run** — eight gold rings in order, 3:20 par. Centre
   hits chain slipstream boost; split popups call every gate.
2. **Mail Drop** — drop parachute crates (**SPACE**) onto three painted
   pads. The gusting westerly drifts your crate east, so aim upwind — the
   HUD wind readout tells you how much.
3. **Meridian Rescue** — find the stranded boat's pulsing red flare, circle
   her low twice to mark the position, then land on runway 36.
4. **Survey Flight** — photograph all six landmarks through the viewfinder,
   no clock. Buzz them low for bonus points.

Every flight ends with a postcard debrief: medal stamp, mission score,
flight time vs par, rings/pads/photos, best landing (grade, sink rate,
centreline offset), hull and fuel remaining, feats earned, and the refit
bench for the next job.

## Flying her

| Keys | What |
| --- | --- |
| ↑ ↓ or W S | pitch (pull ↓ to climb, push ↑ to descend) |
| ← → or A D | bank — bank is what turns her |
| R / F (or Shift / Ctrl) | throttle up / down |
| SPACE | drop mail crate |
| X | survey photograph |
| G | landing gear |
| C | chase / cockpit camera |
| M | mouse steering on/off (click = photo) |
| TAB | cycle refit (title & debrief) |
| P / H | pause / help |
| ENTER | start / finish to debrief |

Touch buttons appear on coarse-pointer devices. Sound (engine, wind,
chimes, stall horn, camera shutter) is synthesized with WebAudio and starts
on your first key press or click.

The flight model rewards discipline: she stalls below 52 kt, turns are
coordinated from bank, thermals over sunlit slopes give free lift (watch
the rising dashed rings), the PAPI lights beside runway 36 show your
glidepath (two white, two red is on profile), and touchdown grading reads
sink rate, centreline, speed and alignment — GREASER to ARRIVAL. Hard
arrivals, belly scrapes, hillside scrapes and ditching all cost hull. A
dashed route ribbon and the Meridian chart minimap always show where the
next job waits.

Instruments are lit in both views: big speed/altitude tapes, compass strip,
artificial horizon, throttle/fuel/hull bars, wind and thermal readouts,
slipstream meter, survey viewfinder and minimap in chase view; five round
steam gauges (knots, altitude, heading, throttle, fuel), warning lamps, a
moving yoke, throttle quadrant and a mail sack in the cockpit.

## The world

Heightfield islands with sand beaches, pine forest and pasture; a harbour
village; a red-and-white lighthouse with a rotating beam; a turning
windmill; a red-rock meridian arch; twin falls; a snow-capped peak; the
home strip with threshold keys, touchdown bars, runway numbers, edge
lights, live PAPI, windsock, hangar and tower; gulls over the harbour, sun
glitter on the teal sea and midday clouds. Everything is generated
deterministically in code.

## Source layout

- `game/index.html` — page shell, canvas, touch buttons
- `game/src/main.js` — the whole game, one authored module: world,
  flight model, four jobs, slipstream + viewfinder mechanics, software-3D
  renderer, chase plane, cockpit, HUD, title/debrief, synthesized sound,
  and deterministic `?shot=cover|cockpit|drop|debrief` screenshot scenes
- `main.ts` — hand-in program: copies `game/` and `screenshots/` to
  `/output` (or `$MAKEFUN_OUTPUT_DIR`) and writes `dossier.json` with the
  vendored make.fun library in `vendor/`

## Run it

```sh
python3 -m http.server -d game 8080   # then open http://localhost:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the dossier
```
