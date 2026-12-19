// main.js — Kestrel Post game loop and state machine. Wires the archipelago,
// flight model, missions, renderer, HUD, cockpit, screens, input and sound
// into one dawn mail run: title -> fly the job -> debrief -> fly again.

import { clamp, attitudeBasis, makeRng } from './math3d.js';
import { terrainHeight, RUNWAY } from './archipelago.js';
import { createPlaneState, stepFlight } from './flight-model.js';
import {
  MISSIONS, createMissionState, updateMission, scoreCrateLanding, noteTouchdown,
} from './missions.js';
import { createWorld, renderScene } from './renderer3d.js';
import { drawHud } from './hud-instruments.js';
import { drawCockpit } from './cockpit-view.js';
import { drawTitle, drawPause, drawDebrief } from './screens.js';
import { InputControls } from './input-controls.js';
import { SoundEngine } from './sound-engine.js';
import { applyShotScene } from './screenshot-scenes.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const WIDTH = canvas.width;
const HEIGHT = canvas.height;

const game = {
  world: createWorld(),
  mode: 'title', // title | flying | paused | debrief
  plane: createPlaneState({ pos: [-1500, 270, -150], heading: 90, speed: 52, throttle: 0.66, gearDown: false, onGround: false }),
  mission: createMissionState('free'),
  selectedMission: 'rings',
  hoverMission: null,
  titleCards: [],
  cameraMode: 'chase',
  cameraShift: 0,
  camPos: null,
  camSnap: true,
  controls: { pitch: 0, roll: 0, throttleDelta: 0 },
  crates: [],
  particles: [],
  banner: null,
  time: 0,
  frameDt: 1 / 60,
  crateCooldown: 0,
  crashTimer: 0,
  debriefTimer: 0,
  alwaysBoat: false,
  shotName: null,
};
game.plane.roll = 16;
game.plane.pitch = 1;

const input = new InputControls(canvas);
const sound = new SoundEngine();
input.onAnyGesture = () => sound.ensure();
input.onHover = (x, y) => {
  const card = game.titleCards.find((c) => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h);
  game.hoverMission = card ? card.id : null;
};
input.onClick = (x, y) => {
  if (game.mode !== 'title') return;
  const card = game.titleCards.find((c) => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h);
  if (card) {
    game.selectedMission = card.id;
    sound.uiClick();
    startMission(card.id);
  }
};

const rng = makeRng(20261219);
function spawnParticles(pos, count, opts) {
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2;
    const spread = opts.spread ?? 6;
    game.particles.push({
      pos: [pos[0] + (rng() - 0.5) * 3, pos[1] + rng() * 2, pos[2] + (rng() - 0.5) * 3],
      vel: [
        Math.cos(a) * spread * rng() + (opts.vx || 0),
        (opts.vy ?? 5) * (0.4 + rng()),
        Math.sin(a) * spread * rng() + (opts.vz || 0),
      ],
      life: 0,
      maxLife: (opts.life ?? 1.1) * (0.6 + rng() * 0.8),
      size: opts.size ?? 2.6,
      col: opts.cols[(rng() * opts.cols.length) | 0],
      alpha: opts.alpha ?? 0.75,
      grav: opts.grav ?? -2.5,
      drag: opts.drag ?? 0.6,
    });
  }
  if (game.particles.length > 420) game.particles.splice(0, game.particles.length - 420);
}

function showBanner(text, sub, col, hold = 2.8) {
  game.banner = { text, sub, col, until: game.time + hold };
}

function startMission(id) {
  const fuel = id === 'rescue' ? 68 : id === 'mail' ? 82 : id === 'rings' ? 92 : 100;
  game.mission = createMissionState(id);
  game.plane = createPlaneState({
    pos: [RUNWAY.x1 + 55, RUNWAY.y + 2.2, RUNWAY.z],
    heading: 90, speed: 0, throttle: 0, fuel, gearDown: true, onGround: true,
  });
  game.crates = [];
  game.particles = [];
  game.banner = null;
  game.crashTimer = 0;
  game.debriefTimer = 0;
  game.cameraMode = 'chase';
  game.cameraShift = 0;
  game.cameraBack = 0;
  game.cameraDrop = 0;
  game.camSnap = true;
  game.mode = 'flying';
  const def = MISSIONS.find((m) => m.id === id);
  showBanner(def.name, 'R for throttle — pull gently at 52 kt to rotate', '#ffb02e', 4.2);
}

function toTitle() {
  game.mode = 'title';
  game.mission = createMissionState('free');
  game.plane = createPlaneState({
    pos: [-1500, 270, -150], heading: 90, speed: 52, throttle: 0.66, gearDown: false, onGround: false,
  });
  game.plane.roll = 16;
  game.crates = [];
  game.particles = [];
  game.banner = null;
  game.cameraMode = 'chase';
  game.cameraShift = 0;
  game.camSnap = true;
  sound.silence();
}

function dropCrate() {
  const { plane, mission } = game;
  if (mission.id !== 'mail') {
    showBanner('No crates aboard', 'Mail Drop carries the post — this job is flying only', '#7fe3e0', 2.2);
    return;
  }
  if (plane.onGround) return;
  if (mission.cratesAboard <= 0) {
    showBanner('Hold empty', 'All crates dropped — land and press ENTER to refly', '#ff8a7a', 2.6);
    return;
  }
  if (game.crateCooldown > 0) return;
  game.crateCooldown = 0.9;
  mission.cratesAboard--;
  const basis = attitudeBasis(plane.heading, plane.pitch, plane.roll);
  game.crates.push({
    pos: [plane.pos[0] - basis.up[0] * 2.4, plane.pos[1] - basis.up[1] * 2.4, plane.pos[2] - basis.up[2] * 2.4],
    vel: [basis.fwd[0] * plane.speed * 0.94, plane.vspeed - 1, basis.fwd[2] * plane.speed * 0.94],
    landed: false,
    seed: rng() * 10,
    releaseSpeed: plane.speed,
    releaseAlt: plane.pos[1] - Math.max(0, terrainHeight(plane.pos[0], plane.pos[2])),
  });
  sound.crateRelease();
}

function updateCrates(dt) {
  for (const crate of game.crates) {
    if (crate.landed) continue;
    // Parachute: horizontal speed bleeds off, descent settles near 6.5 m/s,
    // and the dawn westerly drifts her east — aim upwind of the pad.
    crate.vel[0] += (2.6 - crate.vel[0]) * dt * 0.55;
    crate.vel[2] += (0.4 - crate.vel[2]) * dt * 0.55;
    crate.vel[1] += (-6.5 - crate.vel[1]) * dt * 1.4;
    crate.pos[0] += crate.vel[0] * dt;
    crate.pos[1] += crate.vel[1] * dt;
    crate.pos[2] += crate.vel[2] * dt;
    const groundY = Math.max(0, terrainHeight(crate.pos[0], crate.pos[2])) + 1.8;
    if (crate.pos[1] <= groundY) {
      crate.pos[1] = groundY;
      crate.landed = true;
      const result = scoreCrateLanding(game.mission, crate, game.time);
      sound.crateThud(result.scored);
      spawnParticles(crate.pos, result.scored ? 26 : 14, {
        cols: result.scored ? ['#ffd98a', '#5ee08a', '#fdf3dd'] : ['#c9b18a', '#8a7a5c'],
        spread: 5, vy: 6, size: 2.4, life: 1.2,
      });
      if (result.completedNow) {
        sound.completeFanfare();
        showBanner('MAIL DELIVERED', 'Land her gently, then ENTER for the debrief', '#5ee08a', 4);
      }
    }
  }
}

function handleFlightEvents(events) {
  const { plane, mission } = game;
  for (const ev of events) {
    if (ev.type === 'touchdown') {
      sound.touchdown(ev.sinkRate);
      spawnParticles([plane.pos[0], plane.pos[1] - 1.6, plane.pos[2]], 22, {
        cols: ['#e8dcc0', '#c9b18a', '#ffffff'], spread: 7, vy: 3.4, size: 3, life: 1,
        vx: -Math.sin(plane.heading * Math.PI / 180) * plane.speed * 0.24,
        vz: Math.cos(plane.heading * Math.PI / 180) * plane.speed * 0.24,
      });
      showBanner(`${ev.grade} — ${ev.label}`,
        `sink ${ev.sinkRate.toFixed(1)} m/s · ${Math.round(ev.centreOffset)} m off centreline · score ${ev.score}`,
        ev.score >= 80 ? '#5ee08a' : ev.score >= 55 ? '#ffb02e' : '#ff8a7a', 3.4);
      const outcome = noteTouchdown(mission, plane, ev, game.time);
      if (outcome === 'complete') {
        sound.completeFanfare();
        game.debriefTimer = 2.6;
      }
    } else if (ev.type === 'liftoff') {
      sound.liftoff();
      if (mission.id === 'rings') showBanner('AIRBORNE', 'Ring 1 is east, climbing — follow the amber diamond', '#ffb02e', 3);
    } else if (ev.type === 'stall-start') {
      showBanner('STALL', 'Nose down, throttle up — let her fly again', '#ff5040', 2);
    } else if (ev.type === 'fuel-empty') {
      showBanner('ENGINE OUT', 'Tank dry — glide her somewhere soft, gear down', '#ff5040', 4);
    } else if (ev.type === 'scrape') {
      if (rng() < 0.4) {
        spawnParticles([plane.pos[0], plane.pos[1] - 1, plane.pos[2]], 3, {
          cols: ['#ffd98a', '#ff9a50'], spread: 4, vy: 4, size: 1.8, life: 0.6, grav: -9,
        });
      }
    } else if (ev.type === 'crash') {
      sound.crash();
      spawnParticles(plane.pos, 70, {
        cols: ['#ff9a50', '#ff5040', '#4a4a52', '#2c2c30'], spread: 11, vy: 10, size: 4.2, life: 2.2,
      });
      plane.roll = clamp(plane.roll, -38, 38) || 24;
      plane.pitch = Math.min(plane.pitch, -4);
      game.crashTimer = 2.2;
    } else if (ev.type === 'world-edge') {
      if (!game.edgeWarned || game.time - game.edgeWarned > 9) {
        game.edgeWarned = game.time;
        showBanner('EDGE OF THE CHART', 'Turn back — the mail route ends at the horizon', '#7fe3e0', 3);
      }
    }
  }
}

function handleMissionEvents(events) {
  const { plane, mission } = game;
  for (const ev of events) {
    if (ev === 'ring') {
      sound.ringChime();
      spawnParticles(plane.pos, 30, {
        cols: ['#ffd98a', '#ffb02e', '#ffffff'], spread: 9, vy: 2, size: 2.6, life: 0.9, grav: -1,
      });
    } else if (ev === 'complete') {
      sound.completeFanfare();
      showBanner('JOB COMPLETE', 'Land her gently, then ENTER for the debrief', '#5ee08a', 4.5);
    } else if (ev === 'found-boat') {
      sound.ringChime();
      showBanner('FLARE SIGHTED', 'Circle the boat low — twice round, under 170 m', '#ff8a7a', 3.6);
    } else if (ev === 'circle') {
      sound.ringChime();
    }
    void mission;
  }
}

function handlePresses() {
  for (const code of input.drainPresses()) {
    if (game.mode === 'title') {
      const idx = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(code);
      if (idx >= 0) {
        game.selectedMission = MISSIONS[idx].id;
        sound.uiClick();
      } else if (code === 'Enter' || code === 'Space') {
        sound.ensure();
        startMission(game.selectedMission);
      }
    } else if (game.mode === 'flying') {
      if (code === 'Space') dropCrate();
      else if (code === 'KeyG') {
        if (game.plane.onGround && game.plane.gearDown) {
          showBanner('GEAR LOCKED DOWN', 'Weight on wheels — retract after liftoff', '#ffb02e', 2);
        } else {
          game.plane.gearDown = !game.plane.gearDown;
          sound.gearClunk();
          showBanner(game.plane.gearDown ? 'GEAR DOWN' : 'GEAR UP',
            game.plane.gearDown ? 'Three greens — ready to land' : 'Clean wing, less drag', '#7fe3e0', 1.8);
        }
      } else if (code === 'KeyC') {
        game.cameraMode = game.cameraMode === 'chase' ? 'cockpit' : 'chase';
        game.camSnap = true;
        sound.uiClick();
      } else if (code === 'KeyM') {
        input.mouseSteer = !input.mouseSteer;
        showBanner(input.mouseSteer ? 'MOUSE STEERING ON' : 'MOUSE STEERING OFF',
          'Move the mouse to bank and pitch', '#7fe3e0', 2);
      } else if (code === 'KeyP' || code === 'Escape') {
        game.mode = 'paused';
        sound.silence();
      } else if (code === 'Enter') {
        if (game.mission.complete || game.plane.crashed) game.mode = 'debrief';
        else if (game.plane.onGround && game.plane.speed < 2 && game.mission.started) game.mode = 'debrief';
      }
    } else if (game.mode === 'paused') {
      if (code === 'KeyP' || code === 'Escape') game.mode = 'flying';
      else if (code === 'Enter') startMission(game.mission.id);
    } else if (game.mode === 'debrief') {
      if (code === 'Enter') startMission(game.mission.id);
      else if (code === 'Escape') toTitle();
    }
  }
}

function updateTitleFlight(dt) {
  // Gentle autopilot circuit over the home island behind the title cards.
  const plane = game.plane;
  plane.heading = (plane.heading + dt * 2.05) % 360;
  const basis = attitudeBasis(plane.heading, 0, 0);
  plane.pos[0] += basis.fwd[0] * plane.speed * dt;
  plane.pos[2] += basis.fwd[2] * plane.speed * dt;
  plane.pos[1] = 272 + Math.sin(game.time * 0.24) * 26;
  plane.roll = 15 + Math.sin(game.time * 0.5) * 3;
  plane.pitch = Math.cos(game.time * 0.24) * 2.4;
  plane.propAngle += dt * 34;
  game.controls = { pitch: 0.1, roll: 0.3, throttleDelta: 0 };
}

function update(dt) {
  game.frameDt = dt;
  handlePresses();
  if (game.mode === 'title') {
    game.time += dt;
    updateTitleFlight(dt);
    return;
  }
  if (game.mode === 'paused' || game.mode === 'debrief') return;
  game.time += dt;
  game.crateCooldown = Math.max(0, game.crateCooldown - dt);
  game.controls = input.read(dt);
  const events = stepFlight(game.plane, game.controls, dt);
  handleFlightEvents(events);
  handleMissionEvents(updateMission(game.mission, game.plane, dt, game.time));
  updateCrates(dt);

  // Exhaust puffs at high power and low speed; prop-wash dust on the strip.
  const plane = game.plane;
  if (!plane.crashed && plane.throttle > 0.55 && plane.speed < 30 && rng() < dt * 22) {
    const basis = attitudeBasis(plane.heading, plane.pitch, plane.roll);
    spawnParticles([
      plane.pos[0] + basis.right[0] * 0.9 + basis.fwd[0] * 3.4,
      plane.pos[1] - 0.7,
      plane.pos[2] + basis.right[2] * 0.9 + basis.fwd[2] * 3.4,
    ], 1, { cols: ['#cfd4d8', '#aab2b8'], spread: 1.2, vy: 0.6, size: 2.2, life: 0.9, alpha: 0.4 });
  }
  if (plane.onGround && plane.speed > 14 && rng() < dt * 30) {
    spawnParticles([plane.pos[0], plane.pos[1] - 1.8, plane.pos[2]], 1, {
      cols: ['#e8dcc0', '#c9b18a'], spread: 3, vy: 2.2, size: 2.8, life: 0.8, alpha: 0.5,
    });
  }
  if (plane.crashed && rng() < dt * 16) {
    spawnParticles(plane.pos, 1, {
      cols: ['#3a3a42', '#55555e'], spread: 1.4, vy: 7, size: 4.6, life: 2.4, alpha: 0.55, grav: 1.5,
    });
  }

  // Particles integrate in every mode that advances time.
  for (const pt of game.particles) {
    pt.life += dt;
    pt.vel[1] += pt.grav * dt;
    const dragK = Math.exp(-dt * pt.drag);
    pt.vel[0] *= dragK;
    pt.vel[2] *= dragK;
    pt.pos[0] += pt.vel[0] * dt;
    pt.pos[1] += pt.vel[1] * dt;
    pt.pos[2] += pt.vel[2] * dt;
  }
  game.particles = game.particles.filter((pt) => pt.life < pt.maxLife);

  sound.update(plane.throttle, plane.speed, plane.stalled, plane.fuel > 0 && !plane.crashed, game.time);

  if (game.crashTimer > 0) {
    game.crashTimer -= dt;
    if (game.crashTimer <= 0) game.mode = 'debrief';
  }
  if (game.debriefTimer > 0 && plane.onGround && plane.speed < 9) {
    game.debriefTimer -= dt;
    if (game.debriefTimer <= 0) game.mode = 'debrief';
  }
  // A completed job + a stopped aeroplane ends the morning politely.
  if (game.mission.complete && plane.onGround && plane.speed < 1.5 && game.mission.landings > 0) {
    game.mode = 'debrief';
  }
}

function render() {
  const view = renderScene(ctx, WIDTH, HEIGHT, game);
  if (game.mode === 'title') {
    drawTitle(ctx, WIDTH, HEIGHT, game);
  } else {
    if (game.mode === 'debrief') {
      // Scene only behind the panel: the airfield tells the story.
    } else if (game.cameraMode === 'cockpit') {
      drawHud(ctx, WIDTH, HEIGHT, game, view, { minimal: true });
      drawCockpit(ctx, WIDTH, HEIGHT, game);
    } else {
      drawHud(ctx, WIDTH, HEIGHT, game, view);
    }
    if (game.mode === 'paused') drawPause(ctx, WIDTH, HEIGHT, game);
    if (game.mode === 'debrief') drawDebrief(ctx, WIDTH, HEIGHT, game);
  }
}

// Deterministic screenshot scenes (?shot=cover|cockpit|drop|landing) pose the
// game and freeze time; normal play runs the full loop.
const shotName = new URLSearchParams(window.location.search).get('shot');
const shotMode = shotName ? applyShotScene(game, shotName) : false;

let lastStamp = performance.now();
function frame(stamp) {
  const dt = clamp((stamp - lastStamp) / 1000, 0, 0.05);
  lastStamp = stamp;
  if (!shotMode) update(dt || 1 / 60);
  else game.frameDt = 1 / 60;
  render();
  if (shotMode) window.__shotReady = true;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
