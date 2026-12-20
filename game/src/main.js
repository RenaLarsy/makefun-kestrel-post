// main.js — game loop and state machine for Kestrel Post: title job cards,
// flying the four dawn jobs, pause/help, and the postcard debrief. Wires
// input, flight model, missions, renderer, HUD, cockpit and sound together.

import { Camera, clamp } from './math-camera.js';
import { windAt } from './world-archipelago.js';
import { freshPlane, stepFlight } from './flight-model.js';
import { JOBS, startJob, tickJob, dropCrate, objective, onTouchdown } from './missions-jobs.js';
import { drawWorld, drawRouteRibbon } from './renderer-dawn.js';
import { drawChasePlane } from './aircraft-chase-model.js';
import { drawHud, drawPopups } from './hud-instruments.js';
import { drawCockpit } from './cockpit-panel.js';
import { drawTitle, drawHelp, drawPause, drawDebrief, jobCardRects, REFITS } from './title-debrief-screens.js';
import { Input } from './input-touch-mouse.js';
import { SoundEngine } from './sound-synth.js';
import { applyShotScene } from './screenshot-scenes.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const input = new Input(canvas);
const sound = new SoundEngine();
const camera = new Camera(1280, 720);

const state = {
  mode: 'title',           // title | fly | pause | help | debrief
  view: 'chase',           // chase | cockpit
  selected: 'rings',
  refit: 'tank',
  plane: freshPlane('tank'),
  job: null,
  popups: [],
  time: 0,
  doneTimer: 0,
  shot: null,
  frames: 0,
};

let viewW = 1280;
let viewH = 720;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  camera.resize(viewW, viewH);
}
window.addEventListener('resize', resize);
resize();

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

function startSelectedJob() {
  state.plane = freshPlane(state.refit);
  state.job = startJob(state.selected);
  state.popups = [];
  state.doneTimer = 0;
  state.view = 'chase';
  state.mode = 'fly';
  const job = JOBS.find((j) => j.id === state.selected);
  announce(`${job.title} started. ${job.blurb}`);
  sound.chime('click');
}

function cycleRefit() {
  const index = REFITS.findIndex((r) => r.id === state.refit);
  state.refit = REFITS[(index + 1) % REFITS.length].id;
  sound.chime('click');
}

function selectJob(id) {
  state.selected = id;
  sound.chime('click');
}

function addPopups(popups) {
  for (const popup of popups) {
    state.popups.push({ ...popup, at: state.time });
    if (popup.kind === 'gold') sound.chime('ring');
    else if (popup.kind === 'coral' || popup.kind === 'mint') sound.chime('delivered');
  }
  state.popups = state.popups.slice(-3);
}

// One-shot keys and clicks, interpreted per screen.
function handleActions() {
  for (const action of input.takeActions()) {
    sound.unlock();
    if (state.shot) continue;
    const digitJob = JOBS.find((j) => j.key === action.replace('Digit', ''));
    if (state.mode === 'title') {
      if (digitJob) selectJob(digitJob.id);
      else if (action === 'Tab') cycleRefit();
      else if (action === 'Enter' || action === 'NumpadEnter') startSelectedJob();
      else if (action === 'KeyH') state.mode = 'help';
      else if (action === 'PointerDown' && input.pointerAt) {
        const rect = jobCardRects(viewW, viewH).find((r) =>
          input.pointerAt.x >= r.x && input.pointerAt.x <= r.x + r.w
          && input.pointerAt.y >= r.y && input.pointerAt.y <= r.y + r.h);
        if (rect) {
          if (state.selected === rect.job.id) startSelectedJob();
          else selectJob(rect.job.id);
        }
      }
    } else if (state.mode === 'fly') {
      if (action === 'KeyC') state.view = state.view === 'chase' ? 'cockpit' : 'chase';
      else if (action === 'KeyG') {
        state.plane.gearDown = !state.plane.gearDown;
        sound.chime('click');
      } else if (action === 'KeyM') {
        input.mouseSteer = !input.mouseSteer;
        announce(input.mouseSteer ? 'Mouse steering on' : 'Mouse steering off');
      } else if (action === 'Space') {
        const crate = dropCrate(state.job, state.plane, state.time);
        if (crate) sound.chime('drop');
      } else if (action === 'KeyP') state.mode = 'pause';
      else if (action === 'KeyH') state.mode = 'help';
      else if (action === 'Escape') state.mode = 'pause';
      else if (action === 'Enter' || action === 'NumpadEnter') state.mode = 'debrief';
    } else if (state.mode === 'pause') {
      if (action === 'KeyP' || action === 'Enter') state.mode = 'fly';
      else if (action === 'KeyH') state.mode = 'help';
      else if (action === 'Escape') { state.mode = 'title'; state.job = null; }
    } else if (state.mode === 'help') {
      if (action === 'KeyH' || action === 'Escape' || action === 'Enter') {
        state.mode = state.job ? 'pause' : 'title';
      }
    } else if (state.mode === 'debrief') {
      if (digitJob) { selectJob(digitJob.id); state.mode = 'title'; }
      else if (action === 'Tab') cycleRefit();
      else if (action === 'Enter' || action === 'NumpadEnter') startSelectedJob();
      else if (action === 'Escape') { state.mode = 'title'; state.job = null; }
    }
  }
}

// Camera poses: chase sits behind and above Kestrel with damped roll;
// cockpit sits at the pilot's eyes; title/debrief orbit the home island.
let chaseRoll = 0;
function poseCamera(dt) {
  const plane = state.plane;
  if (state.mode === 'title' || (state.mode === 'debrief' && !state.shot)) {
    const a = state.time * 0.045 + 2.2;
    const pos = { x: Math.cos(a) * 2900, y: 560, z: Math.sin(a) * 2900 };
    const heading = Math.atan2(-pos.x, -pos.z);
    camera.pose(pos, heading, -0.13, 0);
    return;
  }
  if (state.view === 'cockpit' && state.mode !== 'debrief') {
    camera.pose(
      { x: plane.x, y: plane.y + 3.2, z: plane.z },
      plane.heading, plane.pitch * 0.82, plane.bank * 0.92,
    );
    return;
  }
  chaseRoll += (plane.bank * 0.55 - chaseRoll) * clamp(dt * 3.2, 0, 1);
  const back = 58;
  const pos = {
    x: plane.x - Math.sin(plane.heading) * back,
    y: plane.y + 15 - plane.pitch * 26,
    z: plane.z - Math.cos(plane.heading) * back,
  };
  camera.pose(pos, plane.heading, plane.pitch * 0.72 - 0.035, chaseRoll);
}

function updateFlying(dt) {
  const plane = state.plane;
  const events = stepFlight(plane, input.flightInput(), dt, state.time, state.refit);
  addPopups(tickJob(state.job, plane, dt, state.time));

  if (events.stallStart) sound.chime('stall');
  if (events.touchdown) {
    sound.chime(events.crashed ? 'crash' : 'landing');
    addPopups(onTouchdown(state.job, plane, events.touchdown, state.time));
    const t = events.touchdown;
    state.popups.push({
      text: `${t.label} LANDING · ${t.score}/1000`,
      sub: `sink ${t.sink.toFixed(1)} m/s · ${Math.abs(Math.round(t.across))} m off centreline`,
      kind: t.score >= 720 ? 'mint' : 'grey',
      at: state.time,
    });
    announce(`${t.label} landing, ${t.score} of 1000.`);
  }
  if (events.ditched) {
    sound.chime('crash');
    state.popups.push({
      text: plane.crashed ? 'DITCHED HARD' : 'DITCHED — SHE FLOATS',
      sub: 'the mail is wet, the pilot is fine', kind: 'grey', at: state.time,
    });
  }
  if (events.fuelEmpty) announce('Fuel empty. Glide her home.');

  // Job finished, pranged or ditched: linger on the moment, then debrief.
  const finished = (state.job && state.job.done) || plane.crashed || plane.ditched
    || (plane.onGround && plane.speed < 2 && state.job && state.job.done);
  if (finished) {
    state.doneTimer += dt;
    if (state.doneTimer > 3.4) {
      state.mode = 'debrief';
      sound.chime('fanfare');
    }
  } else {
    state.doneTimer = 0;
  }
  sound.update(plane, true);
}

function render(dt) {
  const plane = state.plane;
  const target = state.job ? objective(state.job, plane) : null;
  const wind = windAt(state.time);
  poseCamera(dt);
  drawWorld(ctx, camera, { plane, job: state.mode === 'title' ? null : state.job, time: state.time });

  if (state.mode === 'fly' || state.mode === 'pause' || state.mode === 'help') {
    drawRouteRibbon(ctx, camera, plane, target);
    if (state.view === 'chase') {
      const span = clamp(viewW * 0.37, 320, 520);
      drawChasePlane(ctx, viewW / 2, viewH * 0.62, span, plane, state.time);
    } else {
      drawCockpit(ctx, viewW, viewH, plane, state.time, wind);
    }
    drawHud(ctx, camera, {
      plane, job: state.job, target, time: state.time, wind, view: state.view,
    });
    drawPopups(ctx, viewW, viewH, state.popups, state.time);
  } else if (state.mode === 'debrief') {
    if (state.shot) {
      const span = clamp(viewW * 0.34, 300, 480);
      drawChasePlane(ctx, viewW * 0.5, viewH * 0.72, span, plane, state.time);
    }
    drawDebrief(ctx, viewW, viewH, state.job, plane, state.refit, state.time);
  } else {
    drawTitle(ctx, viewW, viewH, state.selected, state.refit, state.time);
  }

  if (state.mode === 'pause') drawPause(ctx, viewW, viewH);
  if (state.mode === 'help') drawHelp(ctx, viewW, viewH);
}

let lastStamp = performance.now();
function frame(stamp) {
  const dt = clamp((stamp - lastStamp) / 1000, 0, 0.05);
  lastStamp = stamp;
  state.time += state.mode === 'pause' ? 0 : dt;
  state.frames += 1;
  handleActions();
  if (state.mode === 'fly' && !state.shot) updateFlying(dt);
  else sound.update(state.plane, state.mode === 'fly');
  render(dt);
  if (state.shot && state.frames > 6) window.__shotReady = true;
  requestAnimationFrame(frame);
}

// Screenshot poses (?shot=cover|cockpit|drop|debrief) freeze the flight
// model on a real reached state; normal play never takes this branch.
const shotName = new URLSearchParams(window.location.search).get('shot');
if (shotName) applyShotScene(state, shotName);

announce('Kestrel Post. Pick a job with keys 1 to 4, press Enter to fly.');
requestAnimationFrame(frame);
