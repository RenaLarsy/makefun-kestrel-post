// screenshot-scenes.js — deterministic poses of the real game for the entry
// screenshots (?shot=cover|cockpit|drop|debrief). Each scene sets the same
// state a player would reach by flying there; nothing is composited.

import { freshPlane } from './flight-model.js';
import { startJob } from './missions-jobs.js';
import { DEG } from './math-camera.js';

// Cover: chase view, third ring ahead, lighthouse beyond, sunrise to port,
// split popup still warm. The whole game in one frame.
function coverScene(state) {
  state.mode = 'fly';
  state.view = 'chase';
  state.selected = 'rings';
  state.plane = freshPlane(state.refit);
  Object.assign(state.plane, {
    x: 1420, y: 348, z: 1300,
    heading: 66 * DEG, pitch: 0.03, bank: -0.17,
    speed: 52, throttle: 0.82, gearDown: true, vy: 1.6,
    fuel: 0.86, hull: 1.0,
  });
  state.job = startJob('rings');
  state.job.next = 2;
  state.job.score = 3120;
  state.job.time = 74;
  state.job.centred = 1;
  state.job.message = 'Dead centre on ring 2 — lighthouse next';
  state.job.messageUntil = state.time + 30;
  state.popups = [{
    text: 'DEAD CENTRE  +1480', sub: 'split 0:24 · ring 3 ahead', kind: 'gold', at: state.time - 0.4,
  }];
}

// Cockpit: established on final for runway 09, PAPI two-and-two, steam
// gauges lit, mail sack aboard, rescue job asking for the landing.
function cockpitScene(state) {
  state.mode = 'fly';
  state.view = 'cockpit';
  state.selected = 'rescue';
  state.plane = freshPlane(state.refit);
  Object.assign(state.plane, {
    x: -980, y: 60, z: 8,
    heading: 90 * DEG, pitch: 0.01, bank: 0.03,
    speed: 35, throttle: 0.46, gearDown: true, vy: -1.8,
    fuel: 0.31, hull: 0.94,
  });
  state.job = startJob('rescue');
  state.job.phase = 'home';
  state.job.marked = true;
  state.job.score = 2400;
  state.job.time = 268;
  state.job.message = 'Position marked — bring her home';
  state.job.messageUntil = state.time + 30;
  state.popups = [{
    text: 'POSITION MARKED  +2400', sub: 'land on 09 · fuel is the clock', kind: 'mint', at: state.time - 0.5,
  }];
}

// Mail drop: banked over Lighthouse Point, crate under canopy drifting
// toward the pad, wind readout explaining the aim.
function dropScene(state) {
  state.mode = 'fly';
  state.view = 'chase';
  state.selected = 'mail';
  state.plane = freshPlane(state.refit);
  Object.assign(state.plane, {
    x: 2130, y: 384, z: 740,
    heading: 38 * DEG, pitch: 0.01, bank: 0.27,
    speed: 38, throttle: 0.58, gearDown: true, vy: 0.4,
    fuel: 0.74, hull: 1.0,
  });
  state.job = startJob('mail');
  state.job.next = 1;
  state.job.delivered = [0];
  state.job.cratesLeft = 4;
  state.job.score = 1390;
  state.job.time = 132;
  state.job.message = 'Crate away — westerly is pushing her east';
  state.job.messageUntil = state.time + 30;
  state.job.crates = [{
    x: 2710, y: 232, z: 1120, vx: 6, vz: 3, vy: -7.5,
    sway: 1.2, landed: false, padIndex: 1, releaseAgl: 210, styleBonus: 90,
  }];
  state.popups = [{
    text: 'DELIVERED  +1390', sub: 'Dawnwick green · 11 m from centre', kind: 'coral', at: state.time - 0.6,
  }];
}

// Debrief: postcard panel over the dawn — medal stamp, feats, landing
// numbers and the refit bench for the next job.
function debriefScene(state) {
  state.mode = 'debrief';
  state.view = 'chase';
  state.selected = 'rings';
  state.refit = 'prop';
  state.plane = freshPlane(state.refit);
  Object.assign(state.plane, {
    x: -420, y: 300, z: -520,
    heading: 96 * DEG, pitch: 0.02, bank: -0.12,
    speed: 44, throttle: 0.66, gearDown: true, vy: 0.8,
    fuel: 0.58, hull: 0.96, landings: 1,
    bestLanding: { label: 'GREASER', score: 934, sink: 0.6, across: 3, speed: 33 },
  });
  state.job = startJob('rings');
  state.job.next = 8;
  state.job.centred = 4;
  state.job.score = 8640;
  state.job.time = 187;
  state.job.done = true;
  state.job.feats = ['Dead-centre ring', 'Under par', 'Sharpshooter', 'Greaser at home'];
  state.popups = [];
}

export const SHOT_SCENES = {
  cover: coverScene,
  cockpit: cockpitScene,
  drop: dropScene,
  debrief: debriefScene,
};

export function applyShotScene(state, name) {
  const scene = SHOT_SCENES[name];
  if (!scene) return false;
  scene(state);
  state.shot = name;
  return true;
}
