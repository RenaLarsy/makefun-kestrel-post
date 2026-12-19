# EMBERLINE — Volcano Storm Sorties

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/RenaLarsy/makefun-kestrel-post/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/RenaLarsy/makefun-kestrel-post/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

A complete night flight game in plain static files. The volcano above the
village has woken up: a lava river is running for the sea, an ash front is
rolling in from the north, and you fly *Ember*, the fire-watch plane, on
sorties through both. Software 3D on a 2D canvas — no libraries, no
network, no build step, no image or audio assets. Open `game/index.html`
through any static server and fly.

## The sorties

Pick one on the title screen (keys **1–4**, **ENTER** to fly), and pick a
**refit** with **Q** — five fits that trade real numbers: long tanks,
ash armour, slotted flaps (a slower stall), a turbocharger, or standard.

1. **Ember Rings** — thread 8 glowing rings from the crater rim, down the
   lava river, over the village. Dead-centre passes score double; the
   river's thermal is free lift if you dare use it.
2. **Coolant Drop** — drop parachute pods (**SPACE**) onto 3 painted pads
   in the lava's path. The night wind drifts every pod; aim upwind.
3. **Storm Front** — 6 gates inside the ash front: gusts shove the plane,
   lightning splits the sky, hull is on the line. Armour earns its keep.
4. **Free Flight** — the whole burning island, no clock. Buzz the crater,
   ride the thermal, grease a landing on runway 09/27.

Ten **feats** are tracked across sorties (Dead Centre, Lava Rider,
Bullseye Pod, Storm Rider, Knife-Edge, Greaser…) and every flight ends
with a debrief: grade stamp, time, targets, best landing, hull and fuel.

## Flying her

| Keys | What |
| --- | --- |
| ↑ ↓ or W S | pitch (pull ↓ to climb, push ↑ to descend) |
| ← → or A D | bank — bank is what turns her |
| R / F (or Shift / Ctrl) | throttle up / down |
| SPACE | drop coolant pod |
| G | landing gear |
| B | flaps (slower stall, more drag) |
| C | chase / cockpit camera |
| X | wheel brakes on the ground |
| P | pause |
| ENTER | start / fly again |
| ESC | back to title |

The flight model rewards discipline: lift fades into a stall if you hang
her on the prop, turns are coordinated from bank, ground effect cushions
the flare, the PAPI lights beside runway 09 show your glidepath (two
white, two red is on profile), and touchdown grading reads sink rate,
centreline offset, speed and alignment. Hard arrivals, belly landings and
hillside scrapes all cost hull. Fuel burns with throttle — the turbo fit
is thirsty — and the lava thermal, ash gusts and night wind are always
pushing on the airframe.

Instruments are lit in both views: airspeed/altitude tapes, compass strip,
artificial horizon, throttle/fuel/hull gauges, warning lamps and an island
minimap in chase view; round steam gauges, a moving yoke and a throttle
quadrant in the cockpit. Sound (engine, wind, chimes, thunder) is
synthesized with WebAudio and starts on your first key press or click.

## The island

A heightfield volcano with a glowing crater and ember column, a lava river
running past a lit village into the sea, ash-dark jungle and pine belt,
aurora over the north horizon, moonlight, and runway 09/27 with threshold
keys, centreline dashes, edge lights, PAPI, hangars and a tower beacon.
Everything is generated deterministically in code.

## Source layout (`game/src/`)

One clear job per file, named for what it does:

- `main.js` — game loop, input, mission rules, feats, synthesized sound,
  and the deterministic `?shot=cover|cockpit|storm|drop` scenes the entry
  screenshots are rendered from
- `world.js` — volcanic island heightfield, lava river, runway, village,
  ring/gate/pad placement
- `flight.js` — refits, feats, throttle/lift/stall/thermal/gust model,
  landing grades
- `render.js` — depth-sorted polygon painter: sky, aurora, terrain, lava,
  buildings, rings, the plane, ash and rain
- `hud.js` — tapes, compass, horizon, gauges, minimap, cockpit panel
- `screens.js` — title (sorties, refits, feats, controls), pause, debrief

`main.ts` at the repository root hands the entry in: it copies `game/` and
`screenshots/` to `/output` (or `$MAKEFUN_OUTPUT_DIR`) and writes
`dossier.json` with the vendored make.fun library in `vendor/`.

## Run it

```sh
python3 -m http.server -d game 8080   # then open http://localhost:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the dossier
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
