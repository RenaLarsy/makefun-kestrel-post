// EMBERLINE — Volcano Storm Sorties. Game loop, input, mission rules,
// feats, synthesized sound, and the deterministic ?shot= scenes the entry
// screenshots are rendered from (the real game, posed — never mock-ups).

import { RINGS, GATES, PADS, terrainHeight } from './world.js';
import { REFITS, FEATS, newPlane, stepFlight, forward, agl } from './flight.js';
import { makeCamera, drawSky, drawWorld, drawRing, drawPlane, drawWeather, projector } from './render.js';
import { drawHud, drawCockpit } from './hud.js';
import { SORTIES, drawTitle, drawDebrief, drawPause } from './screens.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
let W = canvas.width, H = canvas.height;
function resize() {
  canvas.width = Math.min(1600, innerWidth);
  canvas.height = Math.min(1000, innerHeight);
  W = canvas.width; H = canvas.height;
}
addEventListener('resize', resize);
resize();

const state = {
  mode: 'title', // title | fly | pause | debrief
  sortie: 0, refitIndex: 0, refit: REFITS[0],
  plane: null, camera: 'chase', t: 0, elapsed: 0, score: 0,
  targetIndex: 0, pods: [], podsLeft: 6, streak: 0,
  feats: new Set(), newFeats: [], toast: null, debrief: null,
  storm: 0, lightning: 0, bolt: null, bestLanding: null,
  input: { pitch: 0, bank: 0, throttle: 0, brake: false },
  sortieName: SORTIES[0].name, objective: '',
  thermalClimb: 0, knifeTime: 0, finished: false,
};
state.plane = newPlane(state.refit);
poseTitlePlane();

function poseTitlePlane() {
  // The title screen flies itself: a slow orbit over the lava river so the
  // first thing a player sees is the burning island, not a menu void.
  const a = state.t * 0.045;
  const p = state.plane;
  p.x = Math.cos(a) * 1150; p.z = -250 + Math.sin(a) * 1150;
  p.y = 560 + Math.sin(state.t * 0.3) * 40;
  p.heading = Math.atan2(-Math.sin(a), Math.cos(a)) + Math.PI;
  p.bank = -0.42; p.pitch = 0.0; p.speed = 56; p.throttle = 0.7; p.gear = false;
}

const keys = new Set();
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  ensureAudio();
  handleKey(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('pointerdown', () => {
  ensureAudio();
  if (state.mode === 'title') startSortie();
});

function handleKey(code) {
  if (state.mode === 'title') {
    if (code >= 'Digit1' && code <= 'Digit4') state.sortie = Number(code.slice(5)) - 1;
    if (code === 'KeyQ') {
      state.refitIndex = (state.refitIndex + 1) % REFITS.length;
      state.refit = REFITS[state.refitIndex];
    }
    if (code === 'Enter') startSortie();
    return;
  }
  if (state.mode === 'debrief') {
    if (code === 'Enter') startSortie();
    if (code === 'Escape') toTitle();
    return;
  }
  if (code === 'KeyP') state.mode = state.mode === 'pause' ? 'fly' : 'pause';
  if (code === 'Escape') toTitle();
  if (state.mode !== 'fly') return;
  const p = state.plane;
  if (code === 'KeyC') state.camera = state.camera === 'chase' ? 'cockpit' : 'chase';
  if (code === 'KeyG') { p.gear = !p.gear; toast(p.gear ? 'Gear down ▽' : 'Gear up △'); }
  if (code === 'KeyB') { p.flaps = !p.flaps; toast(p.flaps ? 'Flaps out — slower stall' : 'Flaps in'); }
  if (code === 'Space') dropPod();
}

function toTitle() {
  state.mode = 'title';
  state.storm = 0; state.lightning = 0; state.pods = [];
  state.plane = newPlane(state.refit);
}

function startSortie() {
  state.refit = REFITS[state.refitIndex];
  state.plane = newPlane(state.refit);
  state.mode = 'fly';
  state.elapsed = 0; state.score = 0; state.targetIndex = 0;
  state.pods = []; state.podsLeft = 6; state.streak = 0;
  state.newFeats = []; state.bestLanding = null; state.finished = false;
  state.thermalClimb = 0; state.knifeTime = 0;
  state.storm = state.sortie === 2 ? 1 : 0.18;
  state.sortieName = SORTIES[state.sortie].name;
  toast(`${state.sortieName} — ${SORTIES[state.sortie].brief.split('.')[0]}`);
  chime(520);
}

function toast(text) { state.toast = { text, at: state.t }; }

function earnFeat(id) {
  if (state.feats.has(id)) return;
  state.feats.add(id);
  const feat = FEATS.find(([f]) => f === id);
  state.newFeats.push(feat[1]);
  toast(`✦ FEAT — ${feat[1]}: ${feat[2]}`);
  state.score += 150;
  chime(880);
}

function dropPod() {
  if (state.sortie !== 1 || state.podsLeft <= 0) {
    if (state.sortie === 1) toast('Pods empty — land and refit');
    return;
  }
  const p = state.plane;
  const [fx, fz] = forward(p);
  state.pods.push({
    x: p.x, y: p.y - 4, z: p.z,
    vx: fx * p.speed, vy: p.vy - 2, vz: fz * p.speed, landed: false, scored: false,
  });
  state.podsLeft--;
  toast(`Pod away — ${state.podsLeft} left`);
}

function finishSortie(title, verdict, gradeOverride) {
  if (state.finished) return;
  state.finished = true;
  earnFeat('nightowl');
  const targets = state.sortie === 0 ? `${state.targetIndex}/8 rings`
    : state.sortie === 2 ? `${state.targetIndex}/6 gates`
    : state.sortie === 1 ? `${state.targetIndex}/3 pads` : 'free flight';
  const par = [150, 180, 165, 9999][state.sortie];
  let grade = gradeOverride;
  if (!grade) {
    const complete = state.sortie === 3 || state.targetIndex >= [8, 3, 6][state.sortie];
    grade = !complete ? 'C' : state.elapsed <= par && state.plane.hull > 70 ? 'S'
      : state.elapsed <= par * 1.25 ? 'A' : 'B';
  }
  state.debrief = {
    title, verdict, grade, time: state.elapsed, score: state.score, targets,
    landing: state.bestLanding, hull: state.plane.hull, fuel: state.plane.fuel,
    newFeats: [...state.newFeats],
  };
  state.mode = 'debrief';
  chime(grade === 'S' || grade === 'A' ? 990 : 440);
}

function updateMissions(dt) {
  const p = state.plane;
  state.objective = SORTIES[state.sortie].objective(state);
  const rings = state.sortie === 0 ? RINGS : state.sortie === 2 ? GATES : null;
  if (rings && state.targetIndex < rings.length) {
    const ring = rings[state.targetIndex];
    const d = Math.hypot(p.x - ring.x, p.y - ring.y, p.z - ring.z);
    if (d < 44) {
      const centre = d < 12;
      state.score += centre ? 400 : 220;
      state.streak++;
      toast(centre ? `◎ DEAD CENTRE +400` : `◎ Ring ${state.targetIndex + 1} cleared +220`);
      earnFeat('first-ring');
      if (d < 12) earnFeat('centreline');
      if (state.streak >= 3) earnFeat('streak');
      if (state.sortie === 2) earnFeat('storm');
      state.targetIndex++;
      chime(centre ? 1040 : 760);
      if (state.targetIndex >= rings.length) {
        toast('All targets cleared — land on runway 09/27 to finish');
      }
    }
  }
  // Pods fall, drift with the wind, burst on the ground.
  for (const pod of state.pods) {
    if (pod.landed) continue;
    pod.vy -= 9.81 * dt * 0.55; // parachute
    pod.vx += (-3.2 - pod.vx) * dt * 0.25;
    pod.vz += (1.4 - pod.vz) * dt * 0.25;
    pod.x += pod.vx * dt; pod.y += pod.vy * dt; pod.z += pod.vz * dt;
    const ground = terrainHeight(pod.x, pod.z);
    if (pod.y <= ground + 2) {
      pod.y = ground + 2; pod.landed = true;
      if (state.sortie === 1 && state.targetIndex < PADS.length && !pod.scored) {
        const pad = PADS[state.targetIndex];
        const d = Math.hypot(pod.x - pad.x, pod.z - pad.z);
        if (d < 90) {
          pod.scored = true;
          const pts = Math.max(120, Math.round(520 - d * 4.4));
          state.score += pts;
          toast(`⬇ ${pad.name} cooled +${pts} (${Math.round(d)} m from centre)`);
          if (d < 25) earnFeat('bullseye');
          state.targetIndex++;
          chime(820);
          if (state.targetIndex >= PADS.length) toast('Village safe — land on runway 09/27');
        } else {
          toast(`Pod missed ${pad.name} by ${Math.round(d)} m`);
          state.streak = 0;
        }
      }
    }
  }
  // Feats that watch the flying itself.
  if (p.thermal > 2.5 && p.vy > 0) {
    state.thermalClimb += p.vy * dt;
    if (state.thermalClimb > 60) earnFeat('thermal');
  }
  if (Math.abs(p.bank) > 1.3) {
    state.knifeTime += dt;
    if (state.knifeTime > 2) earnFeat('knife');
  } else state.knifeTime = 0;
  if (agl(p) < 30 && p.speed > 62 && Math.abs(p.z - 980) < 60 && Math.abs(p.x) < 520) earnFeat('lowpass');
}

function readInput() {
  const i = state.input;
  i.pitch = (keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0)
    - (keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0);
  i.bank = (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0)
    - (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0);
  i.throttle = (keys.has('KeyR') || keys.has('ShiftLeft') ? 1 : 0)
    - (keys.has('KeyF') || keys.has('ControlLeft') ? 1 : 0);
  i.brake = keys.has('KeyX');
  return i;
}

function update(dt) {
  state.t += dt;
  if (state.mode === 'title') { poseTitlePlane(); return; }
  if (state.mode !== 'fly') return;
  state.elapsed += dt;
  const p = state.plane;
  const env = {
    wind: state.sortie === 1 ? [-3.2, 1.4] : [-1.6, 0.7],
    storm: state.storm,
  };
  const events = stepFlight(p, readInput(), env, dt, state.refit, state.t);
  for (const ev of events) {
    if (ev.type === 'touchdown') {
      if (!state.bestLanding || ev.grade.score > state.bestLanding.score) state.bestLanding = ev.grade;
      toast(`Touchdown — grade ${ev.grade.letter} (sink ${ev.grade.sink} m/s, ${ev.grade.centre} m off centre)`);
      if (ev.grade.letter === 'A') earnFeat('greaser');
      state.score += ev.grade.score * 3;
      thud();
      const done = state.sortie === 3 || state.targetIndex >= [8, 3, 6][state.sortie];
      if (done && state.elapsed > 20) {
        finishSortie(`${state.sortieName} complete`, 'The village sleeps. The mountain does not.');
      }
    }
    if (ev.type === 'hard-landing') {
      toast(ev.onStrip ? `Hard arrival — hull -${ev.damage}` : `Off-field arrival — hull -${ev.damage}`);
      thud();
    }
    if (ev.type === 'wrecked') finishSortie('Ember is down', 'The ash keeps her. Fly the sortie again.', 'F');
    if (ev.type === 'liftoff') toast('Airborne');
  }
  updateMissions(dt);
  // Lightning in the front: flash, bolt, delayed thunder.
  if (state.storm > 0.4 && Math.random() < dt * 0.22) {
    state.lightning = 1;
    const bx = 0.15 + Math.random() * 0.7;
    state.bolt = [[bx, 0.05]];
    let x = bx, y = 0.05;
    while (y < 0.52) { x += (Math.random() - 0.5) * 0.06; y += 0.07 + Math.random() * 0.05; state.bolt.push([x, y]); }
    setTimeout(thunder, 350 + Math.random() * 700);
  }
  state.lightning = Math.max(0, state.lightning - dt * 5.5);
  updateAudio();
}

// ---- synthesized sound: engine, wind, chimes, thunder, thud ----
let audio = null;
function ensureAudio() {
  if (audio) { audio.ctx.resume(); return; }
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const engine = ac.createOscillator(); engine.type = 'sawtooth'; engine.frequency.value = 62;
    const engineGain = ac.createGain(); engineGain.gain.value = 0;
    const engineFilter = ac.createBiquadFilter(); engineFilter.type = 'lowpass'; engineFilter.frequency.value = 420;
    engine.connect(engineFilter).connect(engineGain).connect(ac.destination);
    engine.start();
    const noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const wind = ac.createBufferSource(); wind.buffer = noiseBuf; wind.loop = true;
    const windFilter = ac.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 700;
    const windGain = ac.createGain(); windGain.gain.value = 0;
    wind.connect(windFilter).connect(windGain).connect(ac.destination);
    wind.start();
    audio = { ctx: ac, engine, engineGain, windGain, windFilter, noiseBuf };
  } catch { audio = null; }
}
function updateAudio() {
  if (!audio) return;
  const p = state.plane;
  const flying = state.mode === 'fly';
  audio.engine.frequency.value = 48 + p.throttle * 74 + p.speed * 0.22;
  audio.engineGain.gain.value = flying ? 0.028 + p.throttle * 0.05 : 0;
  audio.windGain.gain.value = flying ? Math.min(0.09, p.speed / 900) : 0;
  audio.windFilter.frequency.value = 420 + p.speed * 11;
}
function tone(freq, dur, gain, type = 'sine') {
  if (!audio) return;
  const ac = audio.ctx;
  const osc = ac.createOscillator(); osc.type = type; osc.frequency.value = freq;
  const g = ac.createGain();
  g.gain.setValueAtTime(gain, ac.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(); osc.stop(ac.currentTime + dur);
}
const chime = (f) => { tone(f, 0.5, 0.07); setTimeout(() => tone(f * 1.5, 0.6, 0.05), 90); };
const thud = () => tone(58, 0.35, 0.16, 'triangle');
function thunder() {
  if (!audio) return;
  const ac = audio.ctx;
  const src = ac.createBufferSource(); src.buffer = audio.noiseBuf;
  const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 130;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.22, ac.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 2.2);
  src.connect(f).connect(g).connect(ac.destination);
  src.start();
}

// ---- render ----
function drawPods(cam) {
  const project = projector(cam, W, H);
  for (const pod of state.pods) {
    const s = project([pod.x, pod.y, pod.z]);
    if (!s) continue;
    const r = Math.max(3, 2600 / s[2]);
    if (!pod.landed) { // parachute canopy
      ctx.fillStyle = '#7ce7ff';
      ctx.beginPath(); ctx.arc(s[0], s[1] - r * 1.5, r * 1.5, Math.PI, 0); ctx.fill();
      ctx.strokeStyle = 'rgba(230,240,255,0.7)'; ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(s[0] - r * 1.5, s[1] - r * 1.5); ctx.lineTo(s[0], s[1]);
      ctx.moveTo(s[0] + r * 1.5, s[1] - r * 1.5); ctx.lineTo(s[0], s[1]);
      ctx.stroke();
    }
    ctx.fillStyle = pod.scored ? '#7dffb0' : '#46dcff';
    ctx.beginPath(); ctx.roundRect(s[0] - r * 0.7, s[1] - r * 0.5, r * 1.4, r, 3); ctx.fill();
  }
}

function render() {
  const p = state.plane;
  const cam = makeCamera(p, state.mode === 'fly' || state.mode === 'pause' ? state.camera : 'chase', state.t);
  drawSky(ctx, W, H, cam, state);
  drawWorld(ctx, W, H, cam, state);
  const rings = state.sortie === 0 ? RINGS : state.sortie === 2 ? GATES : null;
  if (rings && state.mode !== 'title') {
    rings.forEach((ring, i) => {
      const status = i < state.targetIndex ? 'done' : i === state.targetIndex ? 'active' : 'next';
      drawRing(ctx, W, H, cam, ring, rings[i - 1], status, state.t);
    });
  }
  drawPods(cam);
  if (!(state.camera === 'cockpit' && state.mode !== 'title')) drawPlane(ctx, W, H, cam, p, state.t);
  drawWeather(ctx, W, H, cam, state);
  if (state.mode === 'title') drawTitle(ctx, W, H, state);
  else if (state.camera === 'cockpit') drawCockpit(ctx, W, H, p, state);
  else drawHud(ctx, W, H, p, state);
  if (state.mode === 'pause') drawPause(ctx, W, H);
  if (state.mode === 'debrief') drawDebrief(ctx, W, H, state);
}

// ---- deterministic screenshot scenes: ?shot=cover|cockpit|storm|drop ----
function applyShot(name) {
  const p = state.plane;
  state.mode = 'fly';
  state.t = 12.4;
  const pose = (o) => Object.assign(p, o);
  if (name === 'cover') {
    state.sortie = 0; state.targetIndex = 3; state.score = 1250; state.elapsed = 42;
    state.sortieName = 'Ember Rings';
    state.objective = SORTIES[0].objective(state);
    pose({ x: 790, y: 575, z: 620, heading: Math.atan2(-330, 540), pitch: 0.03, bank: -0.34, speed: 59, throttle: 0.82, gear: false, fuel: 81, hull: 96, vy: 3.4 });
    state.toast = { text: '▲ LAVA THERMAL — free lift, ring 4 over the river', at: state.t - 0.4 };
  } else if (name === 'cockpit') {
    state.sortie = 3; state.camera = 'cockpit'; state.score = 640; state.elapsed = 96;
    state.sortieName = 'Free Flight';
    state.objective = 'Final runway 09 — two white, two red: on profile';
    pose({ x: -780, y: 104, z: 980, heading: Math.PI / 2, pitch: -0.075, bank: 0.02, speed: 37, throttle: 0.34, gear: true, flaps: true, fuel: 63, hull: 100, vy: -2.1 });
    state.toast = { text: 'Gear down ▽ · flaps out · PAPI on profile', at: state.t - 0.4 };
  } else if (name === 'storm') {
    state.sortie = 2; state.targetIndex = 1; state.score = 980; state.elapsed = 71;
    state.storm = 1; state.lightning = 0.85;
    state.bolt = [[0.72, 0.04], [0.69, 0.16], [0.74, 0.27], [0.70, 0.39], [0.73, 0.52]];
    state.sortieName = 'Storm Front';
    state.objective = SORTIES[2].objective(state);
    state.refit = REFITS[2]; state.refitIndex = 2;
    pose({ x: -1280, y: 725, z: -1600, heading: Math.atan2(580, 150), pitch: 0.07, bank: 0.38, speed: 64, throttle: 0.9, gear: false, fuel: 58, hull: 141, vy: 1.8, gust: 4.2 });
    state.toast = { text: '⚡ ASH FRONT — gate 2 ahead, armour holding', at: state.t - 0.4 };
  } else if (name === 'drop') {
    state.sortie = 1; state.targetIndex = 1; state.score = 1510; state.elapsed = 88;
    state.sortieName = 'Coolant Drop';
    state.objective = SORTIES[1].objective(state);
    pose({ x: 150, y: 400, z: 120, heading: Math.atan2(460, -400), pitch: -0.02, bank: 0.3, speed: 44, throttle: 0.55, gear: false, fuel: 72, hull: 100, vy: -0.6 });
    state.pods = [{ x: 540, y: 265, z: 500, vx: 20, vy: -6, vz: 18, landed: false, scored: false }];
    state.toast = { text: '⬇ Pod away — drifting onto Village green', at: state.t - 0.4 };
  } else if (name === 'title') {
    state.mode = 'title';
    state.feats = new Set(['first-ring', 'thermal']);
  }
}

const shot = new URLSearchParams(location.search).get('shot');
if (shot) applyShot(shot);

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!shot) update(dt);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
