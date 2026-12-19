// screenshot-scenes.js — deterministic ?shot= scenes that pose the real game
// (same renderer, HUD and physics state) for the entry screenshots:
//   ?shot=cover    banking toward the last ring, home strip and sea ahead
//   ?shot=cockpit  final approach to runway 09 from the pilot's seat
//   ?shot=drop     low pass over the village green, crate under its parachute
//   ?shot=landing  debrief panel over the airfield at dawn, Kestrel parked
// Each scene sets position, attitude, mission state and HUD values exactly,
// then main.js renders frozen frames of it.

import { createPlaneState } from './flight-model.js';
import { createMissionState } from './missions.js';
import { terrainHeight } from './archipelago.js';

function baseScene(game, missionId) {
  game.mode = 'flying';
  game.mission = createMissionState(missionId);
  game.mission.started = true;
  game.crates = [];
  game.particles = [];
  game.banner = null;
  game.cameraMode = 'chase';
  game.cameraShift = 0;
  game.cameraDrop = 0;
  game.cameraBack = 0;
  game.camSnap = true;
  game.time = 14.35; // fixed animation phase: prop, beacon, glitter all posed
  game.controls = { pitch: 0, roll: 0, throttleDelta: 0 };
}

export function applyShotScene(game, name) {
  if (name === 'cover') {
    baseScene(game, 'rings');
    game.plane = createPlaneState({
      pos: [-1195, 178, 468], heading: 122, pitch: -1.5, roll: -34,
      speed: 55, throttle: 0.74, fuel: 71, hull: 100, gearDown: false, onGround: false,
    });
    game.plane.propAngle = 0.7;
    game.mission.nextRing = 7; // last ring, then home over the water
    game.mission.elapsed = 168;
    game.mission.score = 1180;
    game.mission.ringSplits = [31, 55, 79, 104, 126, 148, 168];
    game.mission.message = 'Last ring — then home over the glitter';
    game.mission.messageUntil = game.time + 99;
    game.controls = { pitch: 0.15, roll: -0.65, throttleDelta: 0 };
  } else if (name === 'cockpit') {
    baseScene(game, 'rescue');
    game.cameraMode = 'cockpit';
    game.plane = createPlaneState({
      pos: [-795, 60, 695], heading: 90.5, pitch: -2.6, roll: 2.5,
      speed: 34.5, throttle: 0.36, fuel: 34, hull: 92, gearDown: true, onGround: false,
    });
    game.plane.vspeed = -2.4;
    game.plane.propAngle = 2.1;
    game.mission.phase = 'return';
    game.mission.circles = 2;
    game.mission.elapsed = 342;
    game.mission.score = 800;
    game.mission.message = 'Final — runway 09, gear down, two whites two reds';
    game.mission.messageUntil = game.time + 99;
    game.controls = { pitch: 0.1, roll: 0.08, throttleDelta: 0 };
  } else if (name === 'drop') {
    baseScene(game, 'mail');
    game.plane = createPlaneState({
      pos: [1218, 80, -202], heading: 63, pitch: -0.5, roll: 19,
      speed: 36, throttle: 0.52, fuel: 63, hull: 100, gearDown: true, onGround: false,
    });
    game.plane.propAngle = 1.3;
    game.mission.elapsed = 196;
    game.mission.score = 512;
    game.mission.cratesAboard = 4;
    game.mission.padsDone = { farm: 512 };
    game.mission.message = 'Village green — crate away!';
    game.mission.messageUntil = game.time + 99;
    const crateY = terrainHeight(1305, -300) + 42;
    game.crates = [
      { pos: [1305, crateY, -300], vel: [14, -6.5, -6], landed: false, seed: 2.4, releaseSpeed: 36, releaseAlt: 74 },
      { pos: [742, terrainHeight(742, 1974) + 1.8, 1974], vel: [0, 0, 0], landed: true, seed: 5.1, releaseSpeed: 35, releaseAlt: 66 },
    ];
    game.controls = { pitch: 0.05, roll: 0.4, throttleDelta: 0 };
  } else if (name === 'landing') {
    baseScene(game, 'rings');
    game.mode = 'debrief';
    game.plane = createPlaneState({
      pos: [-70, 20.2, 700], heading: 90, pitch: 0, roll: 0,
      speed: 0, throttle: 0, fuel: 58, hull: 100, gearDown: true, onGround: true,
    });
    game.plane.propAngle = 0.45;
    game.mission.nextRing = 8;
    game.mission.elapsed = 187;
    game.mission.score = 1432;
    game.mission.complete = true;
    game.mission.ringSplits = [29, 52, 76, 101, 124, 147, 169, 187];
    game.mission.bestLanding = {
      grade: 'S', label: 'Greaser — barely a chirp', score: 96,
      sinkRate: 0.6, centreOffset: 1.8, alignErr: 1, onStrip: true, damage: 0,
    };
    game.mission.landings = 1;
    game.cameraShift = 72;
    game.cameraBack = 46; // panel centre, Kestrel and strip visible to the left
    game.cameraDrop = 4;
  } else {
    return false;
  }
  game.shotName = name;
  return true;
}
