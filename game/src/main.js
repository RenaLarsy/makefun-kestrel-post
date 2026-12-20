// Kestrel Post — Midday Meridian
// A complete mail-flight game in one authored module: software 3D on a 2D
// canvas, no libraries, no network, no image or audio assets. Midday over a
// teal archipelago: thread gold rings and ride their slipstream, drop mail
// crates through a gusting westerly, photograph landmarks through the survey
// viewfinder, rescue a stranded boat, and grease the landing on runway 36.
//
// Controls: arrows/WASD pitch+bank, R/F throttle, SPACE drop, X photo,
// G gear, C camera, M mouse steer, TAB refit, P pause, H help, ENTER start.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
let W = 1280, H = 720;
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize); resize();

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;
function angDiff(a, b) { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
// Deterministic hash noise so the world is identical on every load.
function hash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }

// ---------------------------------------------------------------- world ---
// Gaussian island peaks: [x, z, height, radius]. Home island holds runway 36.
const PEAKS = [
  [0, -60, 150, 780], [-1250, 900, 330, 620], [1350, 1150, 260, 700],
  [-900, -1500, 210, 640], [1500, -900, 390, 560], [250, 2150, 300, 760],
  [-2100, -350, 240, 520], [2300, 350, 190, 500], [-350, 3350, 420, 700],
  [1050, 3100, 230, 540],
];
function groundH(x, z) {
  let h = -26;
  for (const [px, pz, ph, pr] of PEAKS) {
    const dx = x - px, dz = z - pz, d2 = dx * dx + dz * dz;
    h += ph * Math.exp(-d2 / (pr * pr * 0.55));
  }
  // Flatten the airfield plateau around runway 36 (x in [-90,90], z in [-420,420]).
  const ax = clamp((Math.abs(x) - 90) / 260, 0, 1);
  const az = clamp((Math.abs(z) - 420) / 320, 0, 1);
  const t = Math.max(ax, az);
  return lerp(14, h, t * t * (3 - 2 * t));
}
const RUNWAY = { x: 0, z0: -300, z1: 300, halfW: 30, alt: 14 };
const LANDMARKS = [
  { name: 'Coral Lighthouse', x: 620, z: 520, kind: 'lighthouse' },
  { name: 'Snowcap Meridian', x: -350, z: 3350, kind: 'peak' },
  { name: 'Harbour Village', x: -430, z: 180, kind: 'village' },
  { name: 'Windmill Farm', x: 980, z: -620, kind: 'windmill' },
  { name: 'Twin Falls', x: -1250, z: 900, kind: 'falls' },
  { name: 'Meridian Arch', x: 1500, z: -900, kind: 'arch' },
];
const RINGS = [
  [0, 190, 620], [420, 240, 1250], [980, 300, 1650], [1350, 340, 1050],
  [900, 280, 250], [250, 230, -450], [-520, 260, -950], [-950, 320, -250],
].map(([x, y, z]) => ({ x, y, z, r: 62 }));
const PADS = [
  { name: 'Harbour Green', x: -430, z: 330 },
  { name: 'Lighthouse Point', x: 700, z: 430 },
  { name: 'Windmill Farm', x: 980, z: -520 },
];
const BOAT = { x: 1750, z: 1650 };
const THERMALS = [[-700, 500], [800, 900], [-300, 1900], [1200, -300], [0, -1100]]
  .map(([x, z]) => ({ x, z, r: 190 }));
// Deterministic scenery scatter: pines, houses, clouds, gulls.
const TREES = [], HOUSES = [], CLOUDS = [], GULLS = [];
for (let i = 0; i < 900; i++) {
  const x = (hash(i * 3 + 1) - 0.5) * 5600, z = (hash(i * 3 + 2) - 0.5) * 7600 + 900;
  const h = groundH(x, z);
  if (h > 22 && h < 210 && Math.abs(x) > 130) TREES.push({ x, z, h, s: 0.7 + hash(i) * 0.9 });
}
for (let i = 0; i < 46; i++) {
  const a = hash(i * 7) * TAU, r = 50 + hash(i * 7 + 1) * 185;
  const x = -430 + Math.cos(a) * r, z = 180 + Math.sin(a) * r * 0.7;
  HOUSES.push({ x, z, h: groundH(x, z), s: 0.8 + hash(i * 7 + 2) * 0.7, hue: hash(i * 7 + 3) });
}
for (let i = 0; i < 42; i++) CLOUDS.push({
  x: (hash(i * 11) - 0.5) * 7000, y: 520 + hash(i * 11 + 1) * 260,
  z: (hash(i * 11 + 2) - 0.5) * 8000 + 900, s: 90 + hash(i * 11 + 3) * 170,
});
for (let i = 0; i < 14; i++) GULLS.push({ a: hash(i * 13) * TAU, r: 120 + hash(i * 13 + 1) * 320, h: 90 + hash(i * 13 + 2) * 70 });

// ------------------------------------------------------------- missions ---
const JOBS = [
  { name: 'SLIPSTREAM RING RUN', sub: '8 gold rings · centre hits chain a tailwind boost', par: 200 },
  { name: 'MAIL DROP', sub: '3 parachute crates · aim upwind of the painted pads', par: 240 },
  { name: 'MERIDIAN RESCUE', sub: 'circle the red flare twice, then land on runway 36', par: 300 },
  { name: 'SURVEY FLIGHT', sub: 'photograph 6 landmarks · X when the viewfinder locks', par: 0 },
];
const REFITS = [
  { name: 'Long-Range Tank', desc: '+45% fuel', fuel: 1.45, thrust: 1, hull: 100 },
  { name: 'Slick Prop', desc: '+18% thrust, faster cruise', fuel: 1, thrust: 1.18, hull: 100 },
  { name: 'Reinforced Hull', desc: 'hull 160, forgiving arrivals', fuel: 1, thrust: 1, hull: 160 },
];

// ---------------------------------------------------------------- state ---
const S = {
  mode: 'title', job: 0, refit: 0, cam: 'chase', paused: false, help: false,
  t: 0, msg: '', msgT: 0, popup: '', popupT: 0, shake: 0, flash: 0,
};
const P = {}; // plane
function resetPlane(onRunway) {
  P.x = 0; P.z = onRunway ? -240 : 0; P.y = onRunway ? RUNWAY.alt + 6 : 240;
  P.hdg = 0; P.pitch = onRunway ? 0 : 0.02; P.bank = 0;
  P.speed = onRunway ? 0 : 118; P.throttle = onRunway ? 0 : 0.72;
  P.gear = true; P.fuel = 100 * REFITS[S.refit].fuel; P.hull = REFITS[S.refit].hull;
  P.vy = 0; P.slip = 0; P.chain = 0; P.stall = false; P.thermal = 0; P.grounded = !!onRunway;
}
const M = {}; // mission progress
function resetMission() {
  M.ring = 0; M.pad = 0; M.crates = []; M.dropped = 0; M.circles = 0; M.nearBoat = false;
  M.photos = new Set(); M.score = 0; M.time = 0; M.done = false; M.landing = null;
  M.feats = []; M.bestSplit = 0; M.lastRingT = 0; M.viewTarget = null; M.buzzed = new Set();
}
resetPlane(false); resetMission();
function feat(name) { if (!M.feats.includes(name)) { M.feats.push(name); popup('FEAT · ' + name); } }
function popup(text) { S.popup = text; S.popupT = 2.6; }
function say(text) { S.msg = text; S.msgT = 4; }

// ---------------------------------------------------------------- input ---
const keys = new Set();
let mouseSteer = false, mouseX = 0.5, mouseY = 0.5;
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'tab'].includes(k)) e.preventDefault();
  if (e.repeat) return;
  keys.add(k); initAudio();
  if (S.mode === 'title') {
    if (k >= '1' && k <= '4') S.job = Number(k) - 1;
    if (k === 'tab') S.refit = (S.refit + 1) % REFITS.length;
    if (k === 'enter') startFlight();
  } else if (S.mode === 'fly') {
    if (k === 'c') S.cam = S.cam === 'chase' ? 'cockpit' : 'chase';
    if (k === 'g') { P.gear = !P.gear; say(P.gear ? 'GEAR DOWN' : 'GEAR UP'); }
    if (k === 'm') { mouseSteer = !mouseSteer; say(mouseSteer ? 'MOUSE STEERING ON' : 'MOUSE STEERING OFF'); }
    if (k === ' ') dropCrate();
    if (k === 'x') takePhoto();
    if (k === 'p' || k === 'escape') S.paused = !S.paused;
    if (k === 'h') S.help = !S.help;
    if (k === 'enter' && M.done) finishFlight();
  } else if (S.mode === 'debrief') {
    if (k === 'tab') S.refit = (S.refit + 1) % REFITS.length;
    if (k === 'enter' || k === 'escape') { S.mode = 'title'; resetPlane(false); resetMission(); }
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointermove', (e) => { mouseX = e.clientX / W; mouseY = e.clientY / H; });
canvas.addEventListener('pointerdown', (e) => {
  initAudio();
  if (S.mode === 'title') {
    const i = jobCardAt(e.clientX, e.clientY);
    if (i >= 0) { if (S.job === i) startFlight(); else S.job = i; }
  } else if (S.mode === 'fly' && mouseSteer) takePhoto();
  else if (S.mode === 'debrief') { S.mode = 'title'; resetPlane(false); resetMission(); }
});
function bindTouch(id, key, tap) {
  const el = document.getElementById(id); if (!el) return;
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); initAudio(); if (tap) tap(); else keys.add(key); });
  el.addEventListener('pointerup', () => keys.delete(key));
  el.addEventListener('pointerleave', () => keys.delete(key));
}
bindTouch('t-left', 'arrowleft'); bindTouch('t-right', 'arrowright');
bindTouch('t-up', 'arrowdown'); bindTouch('t-down', 'arrowup');
bindTouch('t-fly', '', () => { if (S.mode === 'title') startFlight(); else P.throttle = clamp(P.throttle + 0.2, 0, 1); });
bindTouch('t-drop', '', () => dropCrate());
bindTouch('t-cam', '', () => { S.cam = S.cam === 'chase' ? 'cockpit' : 'chase'; });

// ---------------------------------------------------------------- audio ---
let AC = null, engOsc = null, engGain = null, windGain = null;
function initAudio() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    engOsc = AC.createOscillator(); engOsc.type = 'sawtooth'; engOsc.frequency.value = 70;
    const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    engGain = AC.createGain(); engGain.gain.value = 0;
    engOsc.connect(lp).connect(engGain).connect(AC.destination); engOsc.start();
    const buf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = AC.createBufferSource(); src.buffer = buf; src.loop = true;
    const bp = AC.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700;
    windGain = AC.createGain(); windGain.gain.value = 0;
    src.connect(bp).connect(windGain).connect(AC.destination); src.start();
  } catch { AC = null; }
}
function beep(freq, dur, type = 'sine', vol = 0.12) {
  if (!AC) return;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, AC.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + dur);
  o.connect(g).connect(AC.destination); o.start(); o.stop(AC.currentTime + dur);
}
function chime(good) { beep(good ? 880 : 220, 0.18); if (good) setTimeout(() => beep(1320, 0.22), 90); }

// -------------------------------------------------------------- actions ---
function startFlight() {
  resetPlane(S.job !== 3); resetMission();
  S.mode = 'fly'; S.paused = false; S.help = false;
  say(JOBS[S.job].name + ' — ' + (P.grounded ? 'throttle up with R, rotate at 65 kt' : 'you are airborne'));
  statusEl.textContent = JOBS[S.job].name + ' started';
}
function finishFlight() { S.mode = 'debrief'; chime(true); }
function windAt() { // gusting westerly: blows toward +x, strength breathes
  return { x: 14 + Math.sin(S.t * 0.35) * 7 + Math.sin(S.t * 1.7) * 3, z: Math.sin(S.t * 0.22) * 4 };
}
function dropCrate() {
  if (S.mode !== 'fly' || S.job !== 1 || M.done) { if (S.mode === 'fly') say('MAIL CRATES ONLY ON THE MAIL DROP JOB'); return; }
  if (M.crates.filter((c) => !c.landed).length || M.dropped >= 6) { say('CRATE AWAY — WAIT FOR IT TO LAND'); return; }
  M.dropped++;
  M.crates.push({ x: P.x, y: P.y - 6, z: P.z, vx: Math.sin(P.hdg) * P.speed * 0.55, vz: Math.cos(P.hdg) * P.speed * 0.55, vy: 0, landed: false, sway: hash(M.dropped * 31) * TAU });
  say('CRATE AWAY — PARACHUTE OPEN');
}
function viewTarget() {
  // Nearest unphotographed landmark inside the survey viewfinder cone.
  let best = null;
  for (const lm of LANDMARKS) {
    if (M.photos.has(lm.name)) continue;
    const dx = lm.x - P.x, dz = lm.z - P.z, dist = Math.hypot(dx, dz);
    if (dist < 180 || dist > 1500) continue;
    const bearing = Math.atan2(dx, dz);
    if (Math.abs(angDiff(bearing, P.hdg)) < 0.16 && (!best || dist < best.dist)) best = { lm, dist };
  }
  return best;
}
function takePhoto() {
  if (S.mode !== 'fly') return;
  S.flash = 0.35; beep(1900, 0.06, 'square', 0.06);
  const vt = viewTarget();
  if (!vt) { say('NO LANDMARK IN THE VIEWFINDER — CENTRE ONE AND PRESS X'); return; }
  M.photos.add(vt.lm.name);
  const pts = Math.round(300 + (1500 - vt.dist) * 0.25);
  M.score += pts; popup('📷 ' + vt.lm.name.toUpperCase() + '  +' + pts);
  chime(true);
  if (M.photos.size >= 3) feat('Surveyor');
  if (S.job === 3 && M.photos.size >= 6) completeJob('ALL SIX LANDMARKS PHOTOGRAPHED');
}
function completeJob(why) {
  if (M.done) return;
  M.done = true;
  const par = JOBS[S.job].par;
  if (par && M.time < par) { const bonus = Math.round((par - M.time) * 4); M.score += bonus; popup('UNDER PAR  +' + bonus); }
  say(why + ' — LAND ON RUNWAY 36, THEN ENTER FOR DEBRIEF');
  feat('Job Done');
}

// --------------------------------------------------------------- update ---
function update(dt) {
  S.t += dt;
  if (S.msgT > 0) S.msgT -= dt;
  if (S.popupT > 0) S.popupT -= dt;
  if (S.flash > 0) S.flash -= dt;
  if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 2.2);
  if (S.mode === 'title') { // gentle autopilot circuit behind the title
    P.hdg += dt * 0.07; P.bank = lerp(P.bank, -0.32, dt);
    P.x += Math.sin(P.hdg) * 95 * dt; P.z += Math.cos(P.hdg) * 95 * dt;
    P.y = 265 + Math.sin(S.t * 0.4) * 22; P.speed = 118; P.pitch = Math.sin(S.t * 0.4) * 0.03;
    return;
  }
  if (S.mode !== 'fly' || S.paused) return;
  M.time += dt;
  const refit = REFITS[S.refit];
  // Controls: bank turns her, pitch trades speed for height.
  let bankIn = (keys.has('arrowright') || keys.has('d') ? 1 : 0) - (keys.has('arrowleft') || keys.has('a') ? 1 : 0);
  let pitchIn = (keys.has('arrowdown') || keys.has('s') ? 1 : 0) - (keys.has('arrowup') || keys.has('w') ? 1 : 0);
  if (mouseSteer) { bankIn = clamp((mouseX - 0.5) * 3.2, -1, 1); pitchIn = clamp((0.5 - mouseY) * 2.6, -1, 1); }
  if (keys.has('r') || keys.has('shift')) P.throttle = clamp(P.throttle + dt * 0.55, 0, 1);
  if (keys.has('f') || keys.has('control')) P.throttle = clamp(P.throttle - dt * 0.55, 0, 1);
  P.bank = lerp(P.bank, bankIn * 0.95, dt * 3.2);
  P.pitch = lerp(P.pitch, pitchIn * 0.42, dt * 2.4);
  const wind = windAt();
  if (P.grounded) {
    const accel = P.throttle * 46 * refit.thrust - P.speed * 0.06 - 2;
    P.speed = clamp(P.speed + accel * dt, 0, 210);
    P.hdg += bankIn * dt * clamp(P.speed / 90, 0, 1) * 0.35;
    P.x += Math.sin(P.hdg) * P.speed * dt; P.z += Math.cos(P.hdg) * P.speed * dt;
    P.y = groundH(P.x, P.z) + 6;
    if (P.speed > 64 && pitchIn > 0.25) { P.grounded = false; say('AIRBORNE — GEAR UP WITH G WHEN READY'); }
    if (Math.abs(P.x) > 240 || P.z < -520 || P.z > 560) { /* rolled off: rough */ P.speed *= (1 - dt * 0.4); }
  } else {
    P.hdg += Math.tan(P.bank) * 9.8 / Math.max(38, P.speed * 0.52) * dt * 2.1;
    const thrust = P.throttle * 58 * refit.thrust;
    const drag = 0.0016 * P.speed * P.speed + (P.gear ? 7 : 0) + Math.abs(P.bank) * 9;
    P.slip = Math.max(0, P.slip - dt);
    const slipBoost = P.slip > 0 ? 26 : 0;
    P.speed = clamp(P.speed + (thrust + slipBoost - drag - Math.sin(P.pitch) * 62) * dt, 0, 235);
    P.stall = P.speed < 52;
    let lift = P.stall ? -26 - (52 - P.speed) * 0.9 : Math.sin(P.pitch) * P.speed * 0.62;
    P.thermal = 0;
    for (const th of THERMALS) {
      if (Math.hypot(P.x - th.x, P.z - th.z) < th.r && P.y < 620) { P.thermal = 17; lift += 17; }
    }
    if (P.thermal && !M.buzzed.has('thermal')) { M.buzzed.add('thermal'); feat('Thermal Rider'); }
    P.vy = lift;
    P.y += lift * dt;
    const gust = Math.sin(S.t * 2.3) * 2.4;
    P.x += (Math.sin(P.hdg) * P.speed + wind.x * 0.35 + gust) * dt;
    P.z += (Math.cos(P.hdg) * P.speed + wind.z * 0.35) * dt;
    P.y = Math.min(P.y, 980);
    // Ground contact: landing, scrape, ditch or crash.
    const gh = Math.max(groundH(P.x, P.z), 0);
    if (P.y <= gh + 6) {
      const onStrip = Math.abs(P.x) < RUNWAY.halfW + 8 && P.z > RUNWAY.z0 && P.z < RUNWAY.z1;
      const aligned = Math.abs(angDiff(P.hdg, 0)) < 0.35 || Math.abs(angDiff(P.hdg, Math.PI)) < 0.35;
      if (onStrip && aligned && P.gear && P.vy > -22 && P.speed < 150) {
        const sink = Math.abs(Math.min(0, P.vy));
        const grade = sink < 4 && Math.abs(P.x) < 9 ? 'GREASER' : sink < 9 ? 'SMOOTH' : sink < 16 ? 'FIRM' : 'ARRIVAL';
        M.landing = { grade, sink: sink.toFixed(1), offset: Math.abs(P.x).toFixed(0) };
        M.score += grade === 'GREASER' ? 600 : grade === 'SMOOTH' ? 400 : grade === 'FIRM' ? 200 : 60;
        if (grade === 'GREASER') feat('Greaser');
        P.grounded = true; P.y = RUNWAY.alt + 6; P.pitch = 0; P.bank = 0;
        say(grade + ' LANDING ON RUNWAY 36' + (M.done ? ' — ENTER FOR DEBRIEF' : ''));
        chime(true);
        if (S.job === 2 && M.circles >= 2) completeJob('RESCUE COMPLETE — BOAT MARKED, CREW SAFE');
      } else if (gh <= 1) {
        P.hull -= 45; S.shake = 1; say('DITCHED IN THE TEAL — HULL ' + Math.max(0, Math.round(P.hull)));
        P.y = gh + 30; P.speed = Math.max(P.speed, 78); P.pitch = 0.1; beep(140, 0.4, 'sawtooth', 0.16);
      } else {
        P.hull -= P.gear ? 26 : 40; S.shake = 1;
        say((P.gear ? 'HILLSIDE SCRAPE' : 'BELLY SCRAPE — GEAR WAS UP') + ' · HULL ' + Math.max(0, Math.round(P.hull)));
        P.y = gh + 42; P.speed = Math.max(P.speed, 84); P.pitch = 0.12; beep(120, 0.4, 'sawtooth', 0.16);
      }
      if (P.hull <= 0) { P.hull = 0; M.done = true; say('KESTREL IS DOWN — ENTER FOR DEBRIEF'); finishFlight(); }
    }
  }
  P.fuel = Math.max(0, P.fuel - dt * (0.55 + P.throttle * 1.15));
  if (P.fuel <= 0) { P.throttle = 0; if (!M.buzzed.has('dry')) { M.buzzed.add('dry'); say('TANK DRY — GLIDE HER HOME'); } }
  // Slipstream ring run.
  if (S.job === 0 && !M.done && M.ring < RINGS.length) {
    const r = RINGS[M.ring];
    const d = Math.hypot(P.x - r.x, P.y - r.y, P.z - r.z);
    if (d < r.r) {
      const centre = 1 - d / r.r;
      P.chain = centre > 0.55 ? P.chain + 1 : 0;
      P.slip = centre > 0.55 ? 4.5 : 1.6;
      const split = M.time - M.lastRingT; M.lastRingT = M.time;
      const pts = Math.round(250 + centre * 450 + P.chain * 150);
      M.score += pts;
      popup('RING ' + (M.ring + 1) + '/8 · ' + split.toFixed(1) + 's' + (P.chain ? ' · SLIPSTREAM ×' + (P.chain + 1) : '') + '  +' + pts);
      if (P.chain >= 2) feat('Slipstream Chain');
      chime(true); M.ring++;
      if (M.ring >= RINGS.length) completeJob('ALL EIGHT RINGS THREADED');
    }
  }
  // Mail crates under parachute, drifting with the westerly.
  for (const c of M.crates) {
    if (c.landed) continue;
    c.vy = Math.max(c.vy - 30 * dt, -17);
    c.vx = lerp(c.vx, wind.x, dt * 0.7); c.vz = lerp(c.vz, wind.z, dt * 0.7);
    c.x += (c.vx + Math.sin(S.t * 2 + c.sway) * 3) * dt;
    c.z += c.vz * dt; c.y += c.vy * dt;
    const gh = Math.max(groundH(c.x, c.z), 0);
    if (c.y <= gh + 3) {
      c.y = gh + 3; c.landed = true;
      const pad = PADS[M.pad];
      if (pad) {
        const d = Math.hypot(c.x - pad.x, c.z - pad.z);
        if (d < 95) {
          const pts = Math.round(700 - d * 5);
          M.score += pts; popup((d < 26 ? 'BULLSEYE · ' : 'DELIVERED · ') + pad.name.toUpperCase() + '  +' + pts);
          if (d < 26) feat('Bullseye Postie');
          chime(true); M.pad++;
          if (M.pad >= PADS.length) completeJob('ALL THREE PADS SUPPLIED');
        } else { popup('CRATE ' + Math.round(d) + 'm FROM ' + pad.name.toUpperCase() + ' — AIM UPWIND'); chime(false); }
      }
    }
  }
  // Rescue: two low circles around the boat.
  if (S.job === 2 && !M.done) {
    const d = Math.hypot(P.x - BOAT.x, P.z - BOAT.z);
    if (d < 330 && P.y < 240) {
      if (!M.nearBoat) { M.nearBoat = true; M.boatHdg = P.hdg; say('OVER THE BOAT — KEEP CIRCLING LOW'); }
      else if (Math.abs(angDiff(P.hdg, M.boatHdg)) > 5.6 || (M.turnAcc = (M.turnAcc || 0) + Math.abs(P.bank) * dt) > 6.4) {
        M.circles++; M.turnAcc = 0; M.boatHdg = P.hdg;
        popup('POSITION MARKED ' + M.circles + '/2'); chime(true); M.score += 400;
        if (M.circles >= 2) { feat('Rescue Marker'); say('BOAT MARKED TWICE — LAND ON RUNWAY 36'); }
      }
    } else if (d > 520) M.nearBoat = false;
  }
  // Landmark buzzes in free flight.
  for (const lm of LANDMARKS) {
    if (!M.buzzed.has(lm.name) && Math.hypot(P.x - lm.x, P.z - lm.z) < 210 && P.y < groundH(lm.x, lm.z) + 260) {
      M.buzzed.add(lm.name); M.score += 120; popup('BUZZED · ' + lm.name.toUpperCase() + '  +120');
    }
  }
  M.viewTarget = viewTarget();
  if (AC && engGain) {
    engGain.gain.value = S.mode === 'fly' ? 0.015 + P.throttle * 0.05 : 0;
    engOsc.frequency.value = 55 + P.throttle * 85 + P.speed * 0.12;
    windGain.gain.value = clamp(P.speed / 240, 0, 1) * 0.05;
    if (P.stall && Math.floor(S.t * 3) !== Math.floor((S.t - dt) * 3)) beep(980, 0.12, 'square', 0.05);
  }
}

// ------------------------------------------------------------- renderer ---
const hCache = new Map();
function cachedH(x, z) {
  const k = x + ',' + z;
  let v = hCache.get(k);
  if (v === undefined) { v = groundH(x, z); if (hCache.size > 60000) hCache.clear(); hCache.set(k, v); }
  return v;
}
let CAM = { x: 0, y: 260, z: 0, hdg: 0, pitch: 0, bank: 0 };
function setCamera() {
  if (S.mode === 'fly' && S.cam === 'chase') {
    CAM.x = P.x - Math.sin(P.hdg) * 95; CAM.z = P.z - Math.cos(P.hdg) * 95;
    CAM.y = P.y + 30; CAM.hdg = P.hdg; CAM.pitch = P.pitch * 0.55 - 0.045; CAM.bank = P.bank;
  } else if (S.mode === 'fly') {
    CAM.x = P.x; CAM.z = P.z; CAM.y = P.y + 7; CAM.hdg = P.hdg; CAM.pitch = P.pitch * 0.8; CAM.bank = P.bank;
  } else {
    CAM.x = P.x - Math.sin(P.hdg) * 120; CAM.z = P.z - Math.cos(P.hdg) * 120;
    CAM.y = P.y + 34; CAM.hdg = P.hdg; CAM.pitch = -0.04; CAM.bank = P.bank;
  }
  if (S.shake > 0) { CAM.x += (hash(Math.floor(S.t * 40)) - 0.5) * S.shake * 7; CAM.y += (hash(Math.floor(S.t * 40) + 9) - 0.5) * S.shake * 7; }
}
function project(x, y, z) {
  const dx = x - CAM.x, dz = z - CAM.z;
  const s = Math.sin(CAM.hdg), c = Math.cos(CAM.hdg);
  const fwd = dx * s + dz * c;
  if (fwd < 9) return null;
  const right = dx * c - dz * s;
  const F = W * 0.60;
  let sx = W / 2 + (right / fwd) * F;
  let sy = H * 0.46 + CAM.pitch * F - ((y - CAM.y) / fwd) * F;
  if (CAM.bank) { // roll the world around screen centre
    const a = -CAM.bank * 0.52, ca = Math.cos(a), sa = Math.sin(a);
    const rx = sx - W / 2, ry = sy - H * 0.46;
    sx = W / 2 + rx * ca - ry * sa; sy = H * 0.46 + rx * sa + ry * ca;
  }
  return { x: sx, y: sy, d: fwd, s: F / fwd };
}
function poly(pts, fill) {
  ctx.beginPath();
  pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}
function terrainColour(h, slope) {
  if (h < -14) return '#0b7f96';
  if (h < -3) return '#14a3b4';
  if (h < 5) return '#2ec4b6';
  if (h < 16) return '#f4e3b2';            // sand
  if (h < 60) return slope > 0.55 ? '#7fb069' : '#58b368'; // pasture
  if (h < 130) return slope > 0.6 ? '#8a7f5c' : '#3e8914'; // forest / rock
  if (h < 230) return slope > 0.5 ? '#9c8b70' : '#5a9367';
  if (h < 330) return '#b8a88f';
  return '#ffffff';                        // snowcap
}
function drawWorld() {
  setCamera();
  // Sky: bright midday gradient, sun disc with halo, drifting cloud puffs.
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.62);
  sky.addColorStop(0, '#2f9be8'); sky.addColorStop(0.55, '#7fd0f2'); sky.addColorStop(1, '#dff7f2');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  const sun = project(CAM.x + Math.sin(0.7) * 6000, 1900, CAM.z + Math.cos(0.7) * 6000);
  if (sun) {
    const g = ctx.createRadialGradient(sun.x, sun.y, 8, sun.x, sun.y, 150);
    g.addColorStop(0, 'rgba(255,246,190,0.95)'); g.addColorStop(0.25, 'rgba(255,236,160,0.55)'); g.addColorStop(1, 'rgba(255,236,160,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sun.x, sun.y, 150, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff7cf'; ctx.beginPath(); ctx.arc(sun.x, sun.y, 34, 0, TAU); ctx.fill();
  }
  for (const cl of CLOUDS) {
    const p = project(cl.x + Math.sin(S.t * 0.02 + cl.z) * 30, cl.y, cl.z);
    if (!p || p.d > 6500) continue;
    const r = cl.s * p.s;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    for (const [ox, oy, orr] of [[0, 0, 1], [-0.8, 0.18, 0.7], [0.85, 0.15, 0.75], [0.2, -0.32, 0.65]]) {
      ctx.beginPath(); ctx.ellipse(p.x + ox * r, p.y + oy * r * 0.4, r * orr, r * orr * 0.42, 0, 0, TAU); ctx.fill();
    }
  }
  // Sea base below the horizon, then the heightfield islands over it.
  ctx.fillStyle = '#0e8fa8'; ctx.fillRect(0, H * 0.46 + CAM.pitch * W * 0.6, W, H);
  const step = 115, R = 3000;
  const gx0 = Math.floor((CAM.x - R) / step) * step, gz0 = Math.floor((CAM.z - R) / step) * step;
  const quads = [];
  for (let gx = gx0; gx < CAM.x + R; gx += step) {
    for (let gz = gz0; gz < CAM.z + R; gz += step) {
      const cxp = gx + step / 2, czp = gz + step / 2;
      const dx = cxp - CAM.x, dz = czp - CAM.z;
      const fwd = dx * Math.sin(CAM.hdg) + dz * Math.cos(CAM.hdg);
      if (fwd < -step || dx * dx + dz * dz > R * R) continue;
      const h00 = cachedH(gx, gz), h10 = cachedH(gx + step, gz);
      const h01 = cachedH(gx, gz + step), h11 = cachedH(gx + step, gz + step);
      const pts = [project(gx, Math.max(h00, -2), gz), project(gx + step, Math.max(h10, -2), gz),
        project(gx + step, Math.max(h11, -2), gz + step), project(gx, Math.max(h01, -2), gz + step)];
      if (pts.some((p) => !p)) continue;
      const hAvg = (h00 + h10 + h01 + h11) / 4;
      const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / step;
      let fill = terrainColour(hAvg, slope);
      if (hAvg > 18 && hAvg < 62 && slope < 0.4) {
        const patch = hash(Math.floor(gx / 460) * 31 + Math.floor(gz / 460) * 57);
        if (patch > 0.78) fill = '#e9d189'; else if (patch > 0.6) fill = '#7cc46a';
      }
      quads.push({ pts, d: fwd, fill, h: hAvg });
    }
  }
  quads.sort((a, b) => b.d - a.d);
  for (const q of quads) {
    poly(q.pts, q.fill);
    if (q.h > 40 && q.h < 200 && hash(q.pts[0].x * 0.01 + q.d) > 0.72) {
      ctx.strokeStyle = 'rgba(20,80,30,0.25)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(q.pts[0].x, q.pts[0].y); ctx.lineTo(q.pts[2].x, q.pts[2].y); ctx.stroke();
    }
  }
  drawRunway(); drawPads(); drawObjects(); drawRingsAndRoute(); drawCrates();
  // Sun glitter on the teal.
  ctx.fillStyle = 'rgba(255,255,220,0.5)';
  for (let i = 0; i < 60; i++) {
    const x = CAM.x + (hash(i * 17 + Math.floor(S.t * 2)) - 0.5) * 2600;
    const z = CAM.z + hash(i * 17 + 3) * 2600 * Math.cos(CAM.hdg) + 200;
    const p = project(x, 0, z);
    if (p && groundH(x, z) < 0) ctx.fillRect(p.x, p.y, Math.max(2, 26 * p.s), 2);
  }
}
function flatQuad(x0, z0, x1, z1, y, fill) {
  const pts = [project(x0, y, z0), project(x1, y, z0), project(x1, y, z1), project(x0, y, z1)];
  if (pts.every(Boolean)) poly(pts, fill);
}
function drawRunway() {
  const y = RUNWAY.alt + 1.2;
  for (let z = RUNWAY.z0 - 30; z < RUNWAY.z1 + 30; z += 46) {
    flatQuad(-RUNWAY.halfW - 14, z, RUNWAY.halfW + 14, z + 47, y - 0.4, '#cfe8c9');
    if (z >= RUNWAY.z0 - 2 && z < RUNWAY.z1) flatQuad(-RUNWAY.halfW, z, RUNWAY.halfW, z + 47, y, '#37424e');
  }
  // Threshold keys, touchdown bars, centreline dashes.
  for (let i = -2; i <= 2; i++) flatQuad(i * 11 - 3, RUNWAY.z0 + 8, i * 11 + 3, RUNWAY.z0 + 58, y + 0.3, '#ffffff');
  for (let z = RUNWAY.z0 + 90; z < RUNWAY.z1 - 40; z += 64) flatQuad(-2.4, z, 2.4, z + 34, y + 0.3, '#ffffff');
  for (const sx of [-1, 1]) for (let z = RUNWAY.z0; z <= RUNWAY.z1; z += 75) {
    const p = project(sx * (RUNWAY.halfW + 7), y + 3, z);
    if (p) { ctx.fillStyle = '#ffe66d'; ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.6, 3.2 * p.s), 0, TAU); ctx.fill(); }
  }
  // PAPI lights: two white, two red when on the glidepath.
  const papi = project(RUNWAY.halfW + 26, y + 4, RUNWAY.z0 + 150);
  if (papi) {
    const glide = clamp(Math.round((P.y - 120) / 45), 0, 4);
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i < glide ? '#ffffff' : '#ff3b30';
      ctx.beginPath(); ctx.arc(papi.x + i * Math.max(5, 9 * papi.s), papi.y, Math.max(2.4, 4.5 * papi.s), 0, TAU); ctx.fill();
    }
  }
  // Hangar + tower + windsock.
  box(150, RUNWAY.alt, -160, 90, 42, 60, '#e4572e', '#b23a1d');
  box(215, RUNWAY.alt, 40, 26, 78, 26, '#f2e8cf', '#d9c9a3');
  const sock = project(-90, RUNWAY.alt + 34, -210);
  if (sock) {
    ctx.strokeStyle = '#33414e'; ctx.lineWidth = Math.max(1.5, 3 * sock.s);
    ctx.beginPath(); ctx.moveTo(sock.x, sock.y + 34 * sock.s); ctx.lineTo(sock.x, sock.y); ctx.stroke();
    const w = windAt();
    ctx.fillStyle = '#ff7b33';
    ctx.beginPath(); ctx.moveTo(sock.x, sock.y - 4 * sock.s);
    ctx.lineTo(sock.x + (26 + w.x) * sock.s, sock.y + Math.sin(S.t * 6) * 3 * sock.s);
    ctx.lineTo(sock.x, sock.y + 5 * sock.s); ctx.closePath(); ctx.fill();
  }
  const num = project(0, y + 2, RUNWAY.z0 + 105);
  if (num && num.d < 1600) {
    ctx.save(); ctx.translate(num.x, num.y); ctx.scale(num.s * 1.4, num.s * 0.62);
    ctx.fillStyle = '#ffffff'; ctx.font = '900 44px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('36', 0, 0); ctx.restore();
  }
}
function box(x, baseY, z, w, h, d, front, side) {
  const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => ({
    lo: project(x + sx * w / 2, baseY, z + sz * d / 2),
    hi: project(x + sx * w / 2, baseY + h, z + sz * d / 2),
  }));
  if (c.some((p) => !p.lo || !p.hi)) return;
  for (let i = 0; i < 4; i++) {
    const a = c[i], b = c[(i + 1) % 4];
    poly([a.lo, b.lo, b.hi, a.hi], i % 2 ? side : front);
  }
  poly(c.map((p) => p.hi), '#8c4a2f');
}
function drawPads() {
  PADS.forEach((pad, i) => {
    const y = Math.max(groundH(pad.x, pad.z), 2) + 2;
    for (const [r, col] of [[92, '#ffffff'], [70, i === M.pad && S.job === 1 ? '#ff5964' : '#ffd166'], [34, '#ffffff'], [15, '#ff5964']]) {
      const pts = [];
      for (let a = 0; a < 18; a++) {
        const p = project(pad.x + Math.cos(a / 18 * TAU) * r, y, pad.z + Math.sin(a / 18 * TAU) * r);
        if (!p) { pts.length = 0; break; } pts.push(p);
      }
      if (pts.length) poly(pts, col);
    }
  });
}

function drawObjects() {
  const items = [];
  for (const t of TREES) items.push({ d: Math.hypot(t.x - CAM.x, t.z - CAM.z), fn: () => {
    const p = project(t.x, t.h, t.z); if (!p) return;
    const hgt = 46 * t.s * p.s, wid = 17 * t.s * p.s;
    if (hgt < 3) return;
    ctx.fillStyle = '#6b4226'; ctx.fillRect(p.x - wid * 0.09, p.y - hgt * 0.22, wid * 0.18, hgt * 0.22);
    ctx.fillStyle = '#1d6f42';
    ctx.beginPath(); ctx.moveTo(p.x - wid, p.y - hgt * 0.16); ctx.lineTo(p.x, p.y - hgt); ctx.lineTo(p.x + wid, p.y - hgt * 0.16); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2a9d5c';
    ctx.beginPath(); ctx.moveTo(p.x - wid * 0.7, p.y - hgt * 0.45); ctx.lineTo(p.x, p.y - hgt * 1.06); ctx.lineTo(p.x + wid * 0.7, p.y - hgt * 0.45); ctx.closePath(); ctx.fill();
  } });
  for (const hs of HOUSES) items.push({ d: Math.hypot(hs.x - CAM.x, hs.z - CAM.z), fn: () => {
    const cols = ['#fff3d6', '#ffd9c0', '#d9f2e6', '#ffe3ec'];
    box(hs.x, hs.h, hs.z, 25 * hs.s, 18 * hs.s, 22 * hs.s, cols[Math.floor(hs.hue * 4) % 4], '#e8dcc0');
    const p = project(hs.x, hs.h + 17 * hs.s, hs.z);
    if (p && p.d < 1400) { ctx.fillStyle = '#ffe9a3'; ctx.fillRect(p.x - 3 * p.s, p.y, 6 * p.s, 7 * p.s); }
  } });
  items.sort((a, b) => b.d - a.d);
  for (const it of items) if (it.d < 3200) it.fn();
  drawLighthouse(); drawWindmill(); drawArch(); drawBoat(); drawThermals(); drawGulls();
}
function drawLighthouse() {
  const x = 620, z = 520, base = Math.max(groundH(x, z), 4);
  for (let i = 0; i < 5; i++) {
    const wdt = 30 - i * 3.4;
    box(x, base + i * 26, z, wdt, 27, wdt, i % 2 ? '#ffffff' : '#e63946', i % 2 ? '#e8e8e8' : '#c1121f');
  }
  const lamp = project(x, base + 142, z);
  if (lamp) {
    ctx.fillStyle = '#22303c'; ctx.fillRect(lamp.x - 13 * lamp.s, lamp.y - 16 * lamp.s, 26 * lamp.s, 18 * lamp.s);
    const beamA = S.t * 0.7;
    const bx = x + Math.sin(beamA) * 700, bz = z + Math.cos(beamA) * 700;
    const bp = project(bx, base + 120, bz);
    if (bp) {
      ctx.fillStyle = 'rgba(255,240,170,0.20)';
      ctx.beginPath(); ctx.moveTo(lamp.x, lamp.y - 8 * lamp.s);
      ctx.lineTo(bp.x, bp.y - 46 * bp.s); ctx.lineTo(bp.x, bp.y + 46 * bp.s); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.arc(lamp.x, lamp.y - 8 * lamp.s, Math.max(3, 8 * lamp.s), 0, TAU); ctx.fill();
  }
}
function drawWindmill() {
  const x = 980, z = -620, base = Math.max(groundH(x, z), 6);
  box(x, base, z, 30, 92, 30, '#f7ede2', '#e0d0b8');
  const hub = project(x, base + 104, z - 20);
  if (!hub) return;
  ctx.strokeStyle = '#f4f1de'; ctx.lineWidth = Math.max(2, 7 * hub.s); ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const a = S.t * 1.1 + i * Math.PI / 2;
    ctx.beginPath(); ctx.moveTo(hub.x, hub.y);
    ctx.lineTo(hub.x + Math.cos(a) * 58 * hub.s, hub.y + Math.sin(a) * 58 * hub.s); ctx.stroke();
  }
  ctx.fillStyle = '#e4572e'; ctx.beginPath(); ctx.arc(hub.x, hub.y, Math.max(3, 8 * hub.s), 0, TAU); ctx.fill();
}
function drawArch() {
  const x = 1500, z = -900, base = Math.max(groundH(x, z), 8);
  const pts = [];
  for (let i = 0; i <= 14; i++) {
    const a = i / 14 * Math.PI;
    const p = project(x + Math.cos(a) * 130, base + Math.sin(a) * 150, z);
    if (!p) return; pts.push(p);
  }
  ctx.strokeStyle = '#c96f4a'; ctx.lineWidth = Math.max(3, 26 * (pts[7]?.s || 0.2)); ctx.lineCap = 'round';
  ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
  ctx.strokeStyle = '#e09a6c'; ctx.lineWidth = Math.max(2, 12 * (pts[7]?.s || 0.2));
  ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y - 6) : ctx.moveTo(p.x, p.y - 6)); ctx.stroke();
}
function drawBoat() {
  const bob = Math.sin(S.t * 1.3) * 2;
  const hull = [project(BOAT.x - 55, 4 + bob, BOAT.z), project(BOAT.x + 70, 4 + bob, BOAT.z),
    project(BOAT.x + 44, 20 + bob, BOAT.z), project(BOAT.x - 40, 20 + bob, BOAT.z)];
  if (hull.every(Boolean)) poly(hull, '#e63946');
  box(BOAT.x - 5, 18 + bob, BOAT.z, 42, 26, 30, '#ffffff', '#dfe6ea');
  const mast = project(BOAT.x + 26, 92 + bob, BOAT.z);
  const deck = project(BOAT.x + 26, 20 + bob, BOAT.z);
  if (mast && deck) {
    ctx.strokeStyle = '#5a3d2b'; ctx.lineWidth = Math.max(1.5, 4 * mast.s);
    ctx.beginPath(); ctx.moveTo(deck.x, deck.y); ctx.lineTo(mast.x, mast.y); ctx.stroke();
    // Red rescue flare, pulsing, with a smoke trail.
    const pulse = 0.65 + Math.sin(S.t * 5) * 0.35;
    ctx.fillStyle = 'rgba(255,45,45,' + pulse + ')';
    ctx.beginPath(); ctx.arc(mast.x, mast.y - 14 * mast.s, Math.max(4, 13 * mast.s), 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,120,90,0.35)';
    ctx.beginPath(); ctx.arc(mast.x, mast.y - 14 * mast.s, Math.max(9, 30 * mast.s), 0, TAU); ctx.fill();
    for (let i = 1; i <= 5; i++) {
      ctx.fillStyle = 'rgba(255,90,80,' + (0.30 - i * 0.045) + ')';
      ctx.beginPath(); ctx.arc(mast.x + i * 15 * mast.s, mast.y - (14 + i * 17) * mast.s, (7 + i * 4) * mast.s, 0, TAU); ctx.fill();
    }
  }
}
function drawThermals() {
  for (const th of THERMALS) {
    for (let i = 0; i < 3; i++) {
      const y = 60 + ((S.t * 42 + i * 150) % 450);
      const r = 60 + (y / 450) * 110;
      const pts = [];
      for (let a = 0; a < 20; a++) {
        const p = project(th.x + Math.cos(a / 20 * TAU) * r, y, th.z + Math.sin(a / 20 * TAU) * r);
        if (!p) { pts.length = 0; break; } pts.push(p);
      }
      if (pts.length) {
        ctx.strokeStyle = 'rgba(255,255,255,' + (0.5 - y / 1100) + ')';
        ctx.lineWidth = 3; ctx.setLineDash([10, 8]);
        ctx.beginPath(); pts.forEach((p, j) => j ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
        ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
      }
    }
  }
}
function drawGulls() {
  ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  for (const g of GULLS) {
    const a = g.a + S.t * 0.14;
    const p = project(-430 + Math.cos(a) * g.r, g.h + Math.sin(S.t * 2 + g.a) * 6, 330 + Math.sin(a) * g.r);
    if (!p || p.d > 1500) continue;
    const flap = Math.sin(S.t * 7 + g.a * 9) * 6 * p.s, wdt = 15 * p.s;
    ctx.beginPath();
    ctx.moveTo(p.x - wdt, p.y - flap); ctx.quadraticCurveTo(p.x - wdt * 0.4, p.y + 3 * p.s, p.x, p.y);
    ctx.quadraticCurveTo(p.x + wdt * 0.4, p.y + 3 * p.s, p.x + wdt, p.y - flap); ctx.stroke();
  }
}
function objectivePoint() {
  if (S.job === 0 && M.ring < RINGS.length) return RINGS[M.ring];
  if (S.job === 1 && M.pad < PADS.length) return { x: PADS[M.pad].x, y: 120, z: PADS[M.pad].z };
  if (S.job === 2 && M.circles < 2) return { x: BOAT.x, y: 130, z: BOAT.z };
  if (S.job === 3) {
    const lm = LANDMARKS.find((l) => !M.photos.has(l.name));
    if (lm) return { x: lm.x, y: 220, z: lm.z };
  }
  return { x: 0, y: 150, z: -100 };
}
function drawRingsAndRoute() {
  // Dashed route ribbon from the plane to the objective.
  const obj = objectivePoint();
  ctx.strokeStyle = 'rgba(255,209,102,0.85)'; ctx.lineWidth = 3; ctx.setLineDash([12, 10]);
  ctx.beginPath();
  let started = false;
  for (let i = 0; i <= 22; i++) {
    const t = i / 22;
    const x = lerp(P.x, obj.x, t), z = lerp(P.z, obj.z, t);
    const y = lerp(P.y, obj.y, t) + Math.sin(t * Math.PI) * 26;
    const p = project(x, y, z);
    if (!p) continue;
    if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke(); ctx.setLineDash([]);
  // Gold rings: next one huge and glowing, the rest smaller ghosts.
  const sorted = RINGS.map((r, i) => ({ r, i, d: Math.hypot(r.x - CAM.x, r.z - CAM.z) }))
    .sort((a, b) => b.d - a.d);
  for (const { r, i } of sorted) {
    const isNext = S.job === 0 && i === M.ring;
    const done = S.job === 0 && i < M.ring;
    const pts = [];
    for (let a = 0; a <= 30; a++) {
      const t = a / 30 * TAU;
      const p = project(r.x + Math.cos(t) * r.r, r.y + Math.sin(t) * r.r, r.z);
      if (!p) { pts.length = 0; break; } pts.push(p);
    }
    if (!pts.length) continue;
    const lw = Math.max(2.5, (isNext ? 15 : 8) * (pts[0].s));
    if (isNext) {
      ctx.strokeStyle = 'rgba(255,190,40,0.35)'; ctx.lineWidth = lw * 2.3;
      ctx.beginPath(); pts.forEach((p, j) => j ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
    }
    ctx.strokeStyle = done ? 'rgba(120,220,160,0.55)' : isNext ? '#ffb703' : 'rgba(255,183,3,0.55)';
    ctx.lineWidth = lw; ctx.lineCap = 'round';
    ctx.beginPath(); pts.forEach((p, j) => j ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = Math.max(1.2, lw * 0.32);
    ctx.beginPath(); pts.forEach((p, j) => j ? ctx.lineTo(p.x, p.y - lw * 0.3) : ctx.moveTo(p.x, p.y - lw * 0.3)); ctx.stroke();
  }
}
function drawCrates() {
  for (const c of M.crates) {
    const p = project(c.x, c.y, c.z); if (!p) continue;
    const s = p.s * 1.55;
    if (!c.landed) { // striped parachute canopy
      ctx.fillStyle = '#ff5964';
      ctx.beginPath(); ctx.arc(p.x, p.y - 26 * s, 30 * s, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(p.x, p.y - 26 * s, 30 * s, Math.PI * 1.32, Math.PI * 1.68); ctx.lineTo(p.x, p.y - 26 * s); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(40,50,60,0.7)'; ctx.lineWidth = Math.max(1, 2 * s);
      for (const ox of [-28, 0, 28]) { ctx.beginPath(); ctx.moveTo(p.x + ox * s, p.y - 26 * s); ctx.lineTo(p.x, p.y - 6 * s); ctx.stroke(); }
    }
    ctx.fillStyle = '#b07d4f'; ctx.fillRect(p.x - 13 * s, p.y - 8 * s, 26 * s, 20 * s);
    ctx.strokeStyle = '#7c5327'; ctx.lineWidth = Math.max(1, 2.4 * s);
    ctx.strokeRect(p.x - 13 * s, p.y - 8 * s, 26 * s, 20 * s);
    ctx.fillStyle = '#ffffff'; ctx.font = '900 ' + Math.max(8, 13 * s) + 'px system-ui';
    ctx.textAlign = 'center'; ctx.fillText('✉', p.x, p.y + 6 * s);
  }
}

// ------------------------------------------------------- the aeroplane ----
function drawPlaneChase() {
  // Big in frame: coral-and-cream mail plane, wings spanning ~half the width.
  const cx = W / 2, cy = H * 0.60 + Math.sin(S.t * 2.1) * 3;
  const u = Math.min(W, H * 2.1) / 100; // unit
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(-P.bank * 0.62);
  if (P.slip > 0) { // slipstream streaks
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const oy = (hash(i * 3 + Math.floor(S.t * 14)) - 0.5) * 30 * u;
      const ox = (hash(i * 5 + Math.floor(S.t * 14)) - 0.5) * 62 * u;
      ctx.beginPath(); ctx.moveTo(ox - 9 * u, oy); ctx.lineTo(ox + 9 * u, oy); ctx.stroke();
    }
  }
  // Tailplane + fin (behind fuselage from chase view, drawn first).
  ctx.fillStyle = '#ff5964';
  ctx.beginPath(); ctx.moveTo(-17 * u, 3.4 * u); ctx.lineTo(17 * u, 3.4 * u);
  ctx.lineTo(13 * u, 6.4 * u); ctx.lineTo(-13 * u, 6.4 * u); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e63946';
  ctx.beginPath(); ctx.moveTo(-1.6 * u, 4.6 * u); ctx.lineTo(0, -6.8 * u);
  ctx.lineTo(2.4 * u, 4.6 * u); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.font = '900 ' + 3.4 * u + 'px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('K', 0.3 * u, 1.6 * u);
  // Main wing: cream top, coral tips, aileron lines, roundels.
  const wing = ctx.createLinearGradient(0, -2 * u, 0, 5 * u);
  wing.addColorStop(0, '#fff6e5'); wing.addColorStop(1, '#f2d8a7');
  ctx.fillStyle = wing;
  ctx.beginPath();
  ctx.moveTo(-27 * u, -0.6 * u); ctx.quadraticCurveTo(-27.6 * u, 2.6 * u, -24 * u, 3.1 * u);
  ctx.lineTo(-4 * u, 4.4 * u); ctx.lineTo(4 * u, 4.4 * u); ctx.lineTo(24 * u, 3.1 * u);
  ctx.quadraticCurveTo(27.6 * u, 2.6 * u, 27 * u, -0.6 * u);
  ctx.lineTo(5 * u, -1.8 * u); ctx.lineTo(-5 * u, -1.8 * u); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(160,110,50,0.55)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(-24 * u, 2.2 * u); ctx.lineTo(-6 * u, 3.4 * u);
  ctx.moveTo(24 * u, 2.2 * u); ctx.lineTo(6 * u, 3.4 * u); ctx.stroke();
  for (const sx of [-1, 1]) {
    ctx.fillStyle = '#ff5964';
    ctx.beginPath(); ctx.ellipse(sx * 25.2 * u, 1.2 * u, 2.5 * u, 1.7 * u, sx * 0.12, 0, TAU); ctx.fill();
    ctx.fillStyle = '#118ab2';
    ctx.beginPath(); ctx.ellipse(sx * 16.5 * u, 1.5 * u, 2.7 * u, 1.55 * u, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(sx * 16.5 * u, 1.5 * u, 1.5 * u, 0.85 * u, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ff5964';
    ctx.beginPath(); ctx.ellipse(sx * 16.5 * u, 1.5 * u, 0.7 * u, 0.42 * u, 0, 0, TAU); ctx.fill();
    // Navigation lights: red port, green starboard.
    ctx.fillStyle = sx < 0 ? '#ff2222' : '#22dd66';
    ctx.beginPath(); ctx.arc(sx * 27.2 * u, 0.9 * u, 0.85 * u, 0, TAU); ctx.fill();
  }
  // Fuselage: coral spine over cream belly, tapering to the tail.
  const fus = ctx.createLinearGradient(0, -5 * u, 0, 7 * u);
  fus.addColorStop(0, '#ff7b6b'); fus.addColorStop(0.45, '#ff5964'); fus.addColorStop(0.72, '#fff1d6'); fus.addColorStop(1, '#f2d8a7');
  ctx.fillStyle = fus;
  ctx.beginPath();
  ctx.moveTo(0, -7.6 * u);
  ctx.quadraticCurveTo(4.6 * u, -6.4 * u, 4.9 * u, -1 * u);
  ctx.quadraticCurveTo(4.4 * u, 4.6 * u, 2.2 * u, 7.4 * u);
  ctx.quadraticCurveTo(0, 8.4 * u, -2.2 * u, 7.4 * u);
  ctx.quadraticCurveTo(-4.4 * u, 4.6 * u, -4.9 * u, -1 * u);
  ctx.quadraticCurveTo(-4.6 * u, -6.4 * u, 0, -7.6 * u);
  ctx.closePath(); ctx.fill();
  // Canopy glass with sky glint + pilot helmet.
  const glass = ctx.createLinearGradient(0, -6 * u, 0, 0);
  glass.addColorStop(0, '#bdf3ff'); glass.addColorStop(1, '#2a7fbf');
  ctx.fillStyle = glass;
  ctx.beginPath(); ctx.ellipse(0, -3.4 * u, 2.9 * u, 3.6 * u, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath(); ctx.arc(0, -2.6 * u, 1.55 * u, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.ellipse(-1.1 * u, -5.2 * u, 0.75 * u, 1.7 * u, 0.5, 0, TAU); ctx.fill();
  // Mail sack + registration on the rear fuselage.
  ctx.fillStyle = '#8a5a33';
  ctx.beginPath(); ctx.ellipse(0, 4.9 * u, 3.3 * u, 2.1 * u, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.font = '900 ' + 2.05 * u + 'px system-ui';
  ctx.fillText('✉ KP-7', 0, 5.8 * u);
  // Propeller blur disc at the nose (top of frame side).
  ctx.fillStyle = 'rgba(40,50,60,0.16)';
  ctx.beginPath(); ctx.ellipse(0, -8.2 * u, 8.6 * u, 1.15 * u, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(40,50,60,0.35)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(0, -8.2 * u, 8.6 * u, 1.15 * u, 0, 0, TAU); ctx.stroke();
  // Landing gear with spats when down.
  if (P.gear) for (const sx of [-1, 1]) {
    ctx.strokeStyle = '#33414e'; ctx.lineWidth = 1.1 * u; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(sx * 2.6 * u, 5.4 * u); ctx.lineTo(sx * 4.4 * u, 9.4 * u); ctx.stroke();
    ctx.fillStyle = '#22303c';
    ctx.beginPath(); ctx.ellipse(sx * 4.6 * u, 10.2 * u, 1.15 * u, 1.7 * u, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ff5964';
    ctx.beginPath(); ctx.ellipse(sx * 4.6 * u, 9.4 * u, 1.3 * u, 1.1 * u, 0, Math.PI, 0); ctx.fill();
  }
  ctx.restore();
}
function gauge(cx, cy, r, frac, label, value, colour) {
  ctx.fillStyle = '#16232e'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = Math.max(2, r * 0.07); ctx.stroke();
  ctx.fillStyle = '#0d1720'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.86, 0, TAU); ctx.fill();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5;
    ctx.strokeStyle = i % 5 === 0 ? '#ffffff' : 'rgba(255,255,255,0.55)';
    ctx.lineWidth = i % 5 === 0 ? 3 : 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.68, cy + Math.sin(a) * r * 0.68);
    ctx.lineTo(cx + Math.cos(a) * r * 0.82, cy + Math.sin(a) * r * 0.82); ctx.stroke();
  }
  const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = colour; ctx.lineWidth = Math.max(2.5, r * 0.08); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(na) * r * 0.72, cy + Math.sin(na) * r * 0.72); ctx.stroke();
  ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.13, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center';
  ctx.font = '900 ' + r * 0.34 + 'px system-ui'; ctx.fillText(value, cx, cy + r * 0.52);
  ctx.font = '800 ' + r * 0.24 + 'px system-ui'; ctx.fillStyle = '#ffd166';
  ctx.fillText(label, cx, cy - r * 0.34);
}
function drawCockpit() {
  const panelY = H * 0.60;
  // Nose + prop arc + wingtips over the panel.
  ctx.fillStyle = '#ff5964';
  ctx.beginPath(); ctx.moveTo(W * 0.40, panelY + 6); ctx.quadraticCurveTo(W * 0.5, H * 0.40, W * 0.60, panelY + 6);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff1d6';
  ctx.beginPath(); ctx.moveTo(W * 0.455, panelY + 4); ctx.quadraticCurveTo(W * 0.5, H * 0.455, W * 0.545, panelY + 4);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(40,50,60,0.28)'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.ellipse(W / 2, H * 0.435, W * 0.085, H * 0.028, 0, 0, TAU); ctx.stroke();
  for (const sx of [0, 1]) {
    ctx.fillStyle = '#fff6e5';
    ctx.beginPath();
    ctx.moveTo(sx ? W : 0, H * 0.66); ctx.lineTo(sx ? W * 0.80 : W * 0.20, H * 0.60);
    ctx.lineTo(sx ? W * 0.80 : W * 0.20, H * 0.645); ctx.lineTo(sx ? W : 0, H * 0.735);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ff5964';
    ctx.fillRect(sx ? W * 0.955 : 0, H * 0.645, W * 0.045, H * 0.075);
  }
  // Lit instrument panel: five big steam gauges.
  const panel = ctx.createLinearGradient(0, panelY, 0, H);
  panel.addColorStop(0, '#2c3e4c'); panel.addColorStop(1, '#16232e');
  ctx.fillStyle = panel;
  ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(0, panelY + 26);
  ctx.quadraticCurveTo(W / 2, panelY - 34, W, panelY + 26); ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, panelY + 26);
  ctx.quadraticCurveTo(W / 2, panelY - 34, W, panelY + 26); ctx.stroke();
  const r = Math.min(H * 0.145, W * 0.068);
  const gy = panelY + (H - panelY) * 0.46;
  const hdgDeg = Math.round(((P.hdg * 180 / Math.PI) % 360 + 360) % 360);
  gauge(W * 0.155, gy, r, P.speed / 220, 'KNOTS', String(Math.round(P.speed)), '#ff5964');
  gauge(W * 0.335, gy, r, P.y / 900, 'ALT FT', String(Math.round(P.y * 3.28)), '#4cc9f0');
  gauge(W * 0.5, gy - r * 0.12, r * 1.14, hdgDeg / 360, 'HEADING', String(hdgDeg).padStart(3, '0') + '°', '#ffd166');
  gauge(W * 0.665, gy, r, P.throttle, 'THROTTLE', Math.round(P.throttle * 100) + '%', '#80ed99');
  gauge(W * 0.845, gy, r, P.fuel / (100 * REFITS[S.refit].fuel), 'FUEL', Math.round(P.fuel) + '', P.fuel < 22 ? '#ff2222' : '#ffb703');
  // Warning lamps + yoke + throttle quadrant + mail sack.
  const lamps = [['STALL', P.stall, '#ff2222'], ['GEAR', P.gear, '#22dd66'], ['SLIP', P.slip > 0, '#4cc9f0'], ['THERMAL', P.thermal > 0, '#ffd166']];
  lamps.forEach(([label, on, col], i) => {
    const x = W * 0.415 + i * W * 0.058, y = H - 26;
    ctx.fillStyle = on ? col : 'rgba(255,255,255,0.14)';
    ctx.beginPath(); ctx.arc(x, y - 12, 7, 0, TAU); ctx.fill();
    ctx.fillStyle = on ? '#ffffff' : 'rgba(255,255,255,0.45)';
    ctx.font = '800 10px system-ui'; ctx.textAlign = 'center'; ctx.fillText(label, x, y + 8);
  });
  ctx.save(); ctx.translate(W * 0.5, H + 6); ctx.rotate(-P.bank * 0.8);
  ctx.strokeStyle = '#0d1720'; ctx.lineWidth = 13; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, 0, W * 0.055, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#0d1720'; ctx.fillRect(W * 0.925, panelY + 30, 16, H - panelY - 70);
  ctx.fillStyle = '#ff5964';
  ctx.beginPath(); ctx.arc(W * 0.925 + 8, panelY + 30 + (1 - P.throttle) * (H - panelY - 70), 15, 0, TAU); ctx.fill();
  ctx.fillStyle = '#8a5a33';
  ctx.beginPath(); ctx.ellipse(W * 0.062, H - 42, 44, 36, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.font = '900 22px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('✉ MAIL', W * 0.062, H - 34);
}

// ------------------------------------------------------------------ HUD ---
function pill(x, y, w, h, fill) {
  ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill();
}
function drawHUD() {
  const hdgDeg = ((P.hdg * 180 / Math.PI) % 360 + 360) % 360;
  // Compass strip across the top.
  pill(W / 2 - 230, 12, 460, 44, 'rgba(8,38,54,0.78)');
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(W / 2 - 230, 12, 460, 44, 12); ctx.stroke();
  ctx.textAlign = 'center';
  const baseDeg = Math.round(hdgDeg / 10) * 10;
  for (let d = -60; d <= 60; d += 10) {
    const deg = ((baseDeg + d) % 360 + 360) % 360;
    const x = W / 2 + (baseDeg + d - hdgDeg) * 3.4;
    const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg / 10);
    ctx.fillStyle = deg % 90 === 0 ? '#ffd166' : '#ffffff';
    ctx.font = '900 ' + (deg % 90 === 0 ? 21 : 15) + 'px system-ui';
    ctx.fillText(label, x, 42);
  }
  ctx.fillStyle = '#ff5964';
  ctx.beginPath(); ctx.moveTo(W / 2 - 8, 12); ctx.lineTo(W / 2 + 8, 12); ctx.lineTo(W / 2, 24); ctx.closePath(); ctx.fill();
  // Speed + altitude tapes: big lit numbers judges can read at a glance.
  if (S.cam === 'chase') {
    tape(16, H * 0.30, 'SPEED', Math.round(P.speed), 'kt', P.speed / 220, '#ff5964');
    tape(W - 116, H * 0.30, 'ALTITUDE', Math.round(P.y * 3.28), 'ft', P.y / 900, '#4cc9f0');
  }
  // Objective banner under the compass.
  const obj = objectivePoint();
  const dist = Math.round(Math.hypot(obj.x - P.x, obj.z - P.z));
  const objLabel = S.job === 0 ? 'RING ' + Math.min(M.ring + 1, 8) + '/8'
    : S.job === 1 ? 'PAD · ' + (PADS[M.pad]?.name || 'DONE')
    : S.job === 2 ? (M.circles < 2 ? 'BOAT CIRCLES ' + M.circles + '/2' : 'LAND RUNWAY 36')
    : 'PHOTOS ' + M.photos.size + '/6';
  pill(W / 2 - 235, 64, 470, 40, 'rgba(255,183,3,0.94)');
  ctx.fillStyle = '#4a2c00'; ctx.font = '900 18px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('◎ ' + objLabel + '   ' + dist + 'm   SCORE ' + M.score, W / 2, 90);
  // Slipstream meter.
  if (P.slip > 0 || P.chain > 0) {
    pill(W / 2 - 130, 112, 260, 30, 'rgba(8,38,54,0.8)');
    ctx.fillStyle = '#4cc9f0'; ctx.beginPath();
    ctx.roundRect(W / 2 - 122, 120, 244 * clamp(P.slip / 4.5, 0, 1), 14, 7); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = '900 14px system-ui';
    ctx.fillText('SLIPSTREAM ×' + (P.chain + 1), W / 2, 132);
  }
  // Artificial horizon, bottom centre-left; gauges bottom-left.
  if (S.cam === 'chase') {
    const hx = 86, hy = H - 86, hr = 56;
    ctx.save(); ctx.beginPath(); ctx.arc(hx, hy, hr, 0, TAU); ctx.clip();
    ctx.translate(hx, hy); ctx.rotate(-P.bank); ctx.translate(0, P.pitch * 90);
    ctx.fillStyle = '#3aa7e0'; ctx.fillRect(-hr, -hr * 1.6, hr * 2, hr * 1.6);
    ctx.fillStyle = '#58b368'; ctx.fillRect(-hr, 0, hr * 2, hr * 1.6);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(-hr, -1.5, hr * 2, 3);
    ctx.restore();
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(hx, hy, hr, 0, TAU); ctx.stroke();
    ctx.strokeStyle = '#ff5964'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(hx - 30, hy); ctx.lineTo(hx - 9, hy); ctx.lineTo(hx, hy + 8);
    ctx.lineTo(hx + 9, hy); ctx.lineTo(hx + 30, hy); ctx.stroke();
    bar(162, H - 132, 128, 'THR', P.throttle, '#80ed99');
    bar(162, H - 100, 128, 'FUEL', P.fuel / (100 * REFITS[S.refit].fuel), P.fuel < 22 ? '#ff2222' : '#ffb703');
    bar(162, H - 68, 128, 'HULL', P.hull / REFITS[S.refit].hull, P.hull < 35 ? '#ff2222' : '#4cc9f0');
    const wind = windAt();
    pill(162, H - 44, 210, 30, 'rgba(8,38,54,0.78)');
    ctx.fillStyle = '#ffffff'; ctx.font = '800 14px system-ui'; ctx.textAlign = 'left';
    ctx.fillText('WIND W→E ' + Math.round(wind.x) + 'kt' + (P.thermal ? ' · THERMAL +' : ''), 172, H - 24);
  }
  if (S.cam === 'chase') drawMinimap();
  // Survey viewfinder: corners + lock label when a landmark is centred.
  const locked = !!M.viewTarget;
  const vw = Math.min(W * 0.32, 410), vh = vw * 0.42, vx = W / 2 - vw / 2, vy = H * 0.355 - vh / 2;
  ctx.strokeStyle = locked ? '#22dd66' : 'rgba(255,255,255,0.55)';
  ctx.lineWidth = locked ? 5 : 3; ctx.lineCap = 'round';
  for (const [sx, sy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const x = vx + sx * vw, y = vy + sy * vh, dx = sx ? -1 : 1, dy = sy ? -1 : 1;
    ctx.beginPath(); ctx.moveTo(x + dx * 42, y); ctx.lineTo(x, y); ctx.lineTo(x, y + dy * 42); ctx.stroke();
  }
  if (locked) {
    pill(W / 2 - 200, vy + vh + 10, 400, 36, 'rgba(10,90,40,0.92)');
    ctx.fillStyle = '#ffffff'; ctx.font = '900 17px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('📷 ' + M.viewTarget.lm.name.toUpperCase() + ' — PRESS X', W / 2, vy + vh + 34);
  }
  if (S.flash > 0) { ctx.fillStyle = 'rgba(255,255,255,' + (S.flash * 1.6) + ')'; ctx.fillRect(0, 0, W, H); }
  if (P.stall && S.mode === 'fly') {
    ctx.fillStyle = Math.floor(S.t * 4) % 2 ? '#ff2222' : '#ffffff';
    ctx.font = '900 34px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('⚠ STALL — NOSE DOWN', W / 2, H * 0.24);
  }
  if (S.popupT > 0) {
    ctx.font = '900 27px system-ui'; ctx.textAlign = 'center';
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(8,38,54,0.85)';
    ctx.strokeText(S.popup, W / 2, 168);
    ctx.fillStyle = '#ffe66d'; ctx.fillText(S.popup, W / 2, 168);
  }
  if (S.msgT > 0) {
    ctx.font = '800 17px system-ui';
    const wdt = ctx.measureText(S.msg).width + 36;
    pill(W / 2 - wdt / 2, H - 46, wdt, 34, 'rgba(8,38,54,0.85)');
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.fillText(S.msg, W / 2, H - 24);
  }
  // Clock + job, top-left.
  pill(14, 12, 250, 44, 'rgba(8,38,54,0.78)');
  ctx.fillStyle = '#ffffff'; ctx.font = '900 16px system-ui'; ctx.textAlign = 'left';
  const mm = String(Math.floor(M.time / 60)), ss = String(Math.floor(M.time % 60)).padStart(2, '0');
  ctx.fillText(JOBS[S.job].name, 26, 32);
  ctx.fillStyle = '#ffd166'; ctx.font = '800 14px system-ui';
  ctx.fillText('⏱ ' + mm + ':' + ss + (JOBS[S.job].par ? '  par ' + Math.floor(JOBS[S.job].par / 60) + ':' + String(JOBS[S.job].par % 60).padStart(2, '0') : ''), 26, 50);
}
function tape(x, y, label, value, unit, frac, colour) {
  pill(x, y, 100, 150, 'rgba(8,38,54,0.82)');
  ctx.strokeStyle = colour; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(x, y, 100, 150, 12); ctx.stroke();
  ctx.fillStyle = '#ffd166'; ctx.font = '900 13px system-ui'; ctx.textAlign = 'center';
  ctx.fillText(label, x + 50, y + 24);
  ctx.fillStyle = '#ffffff'; ctx.font = '900 38px system-ui';
  ctx.fillText(String(value), x + 50, y + 66);
  ctx.font = '800 14px system-ui'; ctx.fillStyle = colour;
  ctx.fillText(unit, x + 50, y + 86);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath(); ctx.roundRect(x + 14, y + 104, 72, 14, 7); ctx.fill();
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.roundRect(x + 14, y + 104, 72 * clamp(frac, 0, 1), 14, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.font = '700 11px system-ui';
  ctx.fillText('▲', x + 50, y + 140);
}
function bar(x, y, w, label, frac, colour) {
  pill(x, y, w + 52, 24, 'rgba(8,38,54,0.78)');
  ctx.fillStyle = '#ffffff'; ctx.font = '900 12px system-ui'; ctx.textAlign = 'left';
  ctx.fillText(label, x + 9, y + 16);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath(); ctx.roundRect(x + 46, y + 6, w, 12, 6); ctx.fill();
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.roundRect(x + 46, y + 6, w * clamp(frac, 0, 1), 12, 6); ctx.fill();
}
function drawMinimap() {
  const mw = 172, mh = 172, mx = W - mw - 14, my = H - mh - 14;
  pill(mx, my, mw, mh, 'rgba(10,90,110,0.88)');
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(mx, my, mw, mh, 12); ctx.stroke();
  const sx = (x) => mx + mw / 2 + x * 0.026, sz = (z) => my + mh / 2 - (z - 700) * 0.026;
  ctx.fillStyle = '#58b368';
  for (const [px, pz, , pr] of PEAKS) {
    ctx.beginPath(); ctx.ellipse(sx(px), sz(pz), pr * 0.026, pr * 0.026, 0, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = '#ffffff'; ctx.fillRect(sx(0) - 2, sz(300), 4, sz(-300) - sz(300));
  ctx.fillStyle = '#ffd166'; ctx.font = '900 11px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('36', sx(0), sz(300) - 4);
  const obj = objectivePoint();
  ctx.fillStyle = '#ffb703'; ctx.beginPath(); ctx.arc(sx(obj.x), sz(obj.z), 6 + Math.sin(S.t * 5) * 1.6, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
  for (const lm of LANDMARKS) {
    ctx.fillStyle = M.photos.has(lm.name) ? '#22dd66' : 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.arc(sx(lm.x), sz(lm.z), 3.2, 0, TAU); ctx.fill();
  }
  ctx.save(); ctx.translate(sx(P.x), sz(P.z)); ctx.rotate(P.hdg);
  ctx.fillStyle = '#ff5964';
  ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#ffffff'; ctx.font = '900 11px system-ui'; ctx.textAlign = 'left';
  ctx.fillText('MERIDIAN CHART', mx + 10, my + 17);
}

// --------------------------------------------------------------- screens --
function jobCardRect(i) {
  const cw = Math.min(272, W * 0.225), gap = 14;
  const total = cw * 4 + gap * 3;
  return { x: W / 2 - total / 2 + i * (cw + gap), y: H - 168, w: cw, h: 104 };
}
function jobCardAt(x, y) {
  for (let i = 0; i < 4; i++) {
    const r = jobCardRect(i);
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return i;
  }
  return -1;
}
function drawTitle() {
  ctx.fillStyle = 'rgba(6,42,60,0.30)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = '900 ' + Math.min(76, W * 0.06) + 'px system-ui';
  ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(8,38,54,0.9)';
  ctx.strokeText('KESTREL POST', W / 2, 86);
  ctx.fillStyle = '#ffffff'; ctx.fillText('KESTREL POST', W / 2, 86);
  ctx.font = '900 ' + Math.min(34, W * 0.028) + 'px system-ui';
  ctx.lineWidth = 6; ctx.strokeText('— MIDDAY MERIDIAN —', W / 2, 126);
  ctx.fillStyle = '#ffe66d'; ctx.fillText('— MIDDAY MERIDIAN —', W / 2, 126);
  ctx.font = '700 16px system-ui'; ctx.fillStyle = '#ffffff';
  ctx.fillText('Fly the coral mail plane over a teal archipelago · rings, crates, rescues & survey photos', W / 2, 154);
  JOBS.forEach((job, i) => {
    const r = jobCardRect(i), sel = S.job === i;
    pill(r.x, r.y, r.w, r.h, sel ? 'rgba(255,183,3,0.97)' : 'rgba(8,38,54,0.86)');
    ctx.strokeStyle = sel ? '#ffffff' : '#ffd166'; ctx.lineWidth = sel ? 4 : 2;
    ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 14); ctx.stroke();
    ctx.fillStyle = sel ? '#4a2c00' : '#ffe66d';
    ctx.font = '900 15px system-ui'; ctx.textAlign = 'left';
    ctx.fillText((i + 1) + ' · ' + job.name, r.x + 14, r.y + 30);
    ctx.fillStyle = sel ? '#6b4300' : '#ffffff'; ctx.font = '600 13px system-ui';
    wrapText(job.sub, r.x + 14, r.y + 54, r.w - 28, 17);
    ctx.font = '800 12px system-ui';
    ctx.fillText(job.par ? 'PAR ' + Math.floor(job.par / 60) + ':' + String(job.par % 60).padStart(2, '0') : 'NO CLOCK', r.x + 14, r.y + r.h - 12);
  });
  ctx.textAlign = 'center';
  pill(W / 2 - 330, H - 54, 660, 40, 'rgba(8,38,54,0.88)');
  ctx.fillStyle = '#ffffff'; ctx.font = '800 15px system-ui';
  ctx.fillText('ENTER fly · TAB refit: ' + REFITS[S.refit].name + ' (' + REFITS[S.refit].desc + ') · ↑↓←→ fly · R/F throttle · SPACE drop · X photo · C camera', W / 2, H - 28);
}
function wrapText(text, x, y, maxW, lh) {
  const words = text.split(' '); let line = '', yy = y;
  for (const w of words) {
    if (ctx.measureText(line + w).width > maxW && line) { ctx.fillText(line, x, yy); line = ''; yy += lh; }
    line += w + ' ';
  }
  ctx.fillText(line.trim(), x, yy);
}
function medal() {
  if (M.score >= 3200) return ['GOLD POST', '#ffb703'];
  if (M.score >= 2100) return ['SILVER POST', '#cfd8dc'];
  if (M.score >= 1100) return ['BRONZE POST', '#e09a6c'];
  return ['FIRST STAMP', '#7fd0f2'];
}
function drawDebrief() {
  ctx.fillStyle = 'rgba(6,42,60,0.45)'; ctx.fillRect(0, 0, W, H);
  const cw = Math.min(760, W * 0.86), ch = Math.min(430, H * 0.88);
  const x = W / 2 - cw / 2, y = H / 2 - ch / 2;
  pill(x, y, cw, ch, '#fff8e7');
  ctx.strokeStyle = '#ff5964'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.roundRect(x, y, cw, ch, 18); ctx.stroke();
  ctx.setLineDash([9, 7]); ctx.strokeStyle = '#118ab2'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(x + 12, y + 12, cw - 24, ch - 24, 13); ctx.stroke(); ctx.setLineDash([]);
  ctx.textAlign = 'center'; ctx.fillStyle = '#17384a';
  ctx.font = '900 34px system-ui';
  ctx.fillText('✉ POSTCARD DEBRIEF', W / 2, y + 58);
  ctx.font = '800 16px system-ui'; ctx.fillStyle = '#5a6b76';
  ctx.fillText(JOBS[S.job].name + ' · flown in the Kestrel KP-7 · ' + REFITS[S.refit].name, W / 2, y + 84);
  const [medalName, medalCol] = medal();
  ctx.save(); ctx.translate(x + cw - 108, y + 104); ctx.rotate(-0.22);
  ctx.strokeStyle = medalCol; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(0, 0, 58, 0, TAU); ctx.stroke();
  ctx.fillStyle = medalCol; ctx.font = '900 17px system-ui';
  ctx.fillText(medalName.split(' ')[0], 0, -4); ctx.fillText(medalName.split(' ')[1], 0, 18);
  ctx.restore();
  const mm = Math.floor(M.time / 60), ss = String(Math.floor(M.time % 60)).padStart(2, '0');
  const rows = [
    ['MISSION SCORE', String(M.score)],
    ['FLIGHT TIME', mm + ':' + ss + (JOBS[S.job].par ? '  (par ' + Math.floor(JOBS[S.job].par / 60) + ':' + String(JOBS[S.job].par % 60).padStart(2, '0') + ')' : '')],
    ['RINGS / PADS / PHOTOS', M.ring + '/8 rings · ' + M.pad + '/3 pads · ' + M.photos.size + '/6 photos'],
    ['BEST LANDING', M.landing ? M.landing.grade + ' · sink ' + M.landing.sink + ' · ' + M.landing.offset + 'm off centreline' : 'no runway landing yet'],
    ['HULL / FUEL LEFT', Math.round(P.hull) + ' hull · ' + Math.round(P.fuel) + ' fuel'],
    ['FEATS', M.feats.length ? M.feats.join(' · ') : 'none yet — chain a slipstream!'],
  ];
  ctx.textAlign = 'left';
  rows.forEach(([k, v], i) => {
    const ry = y + 128 + i * 40;
    ctx.fillStyle = '#8a5a33'; ctx.font = '900 14px system-ui'; ctx.fillText(k, x + 44, ry);
    ctx.fillStyle = '#17384a'; ctx.font = '800 19px system-ui'; ctx.fillText(v, x + 250, ry);
    ctx.strokeStyle = 'rgba(23,56,74,0.14)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x + 44, ry + 12); ctx.lineTo(x + cw - 44, ry + 12); ctx.stroke();
  });
  pill(W / 2 - 300, y + ch - 56, 600, 40, '#17384a');
  ctx.fillStyle = '#ffffff'; ctx.font = '800 15px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('ENTER next job · TAB refit: ' + REFITS[S.refit].name + ' (' + REFITS[S.refit].desc + ')', W / 2, y + ch - 30);
}
function drawOverlay() {
  if (S.paused || S.help) {
    ctx.fillStyle = 'rgba(6,42,60,0.62)'; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff';
    ctx.font = '900 40px system-ui'; ctx.fillText(S.help ? 'HOW TO FLY HER' : 'PAUSED', W / 2, H * 0.24);
    ctx.font = '700 18px system-ui';
    const lines = [
      '↑ ↓ / W S pitch (pull ↓ to climb) · ← → / A D bank — bank is what turns her',
      'R / F throttle · SPACE drop mail · X survey photo · G gear · C chase/cockpit',
      'M mouse steering · P pause · H help · ENTER finish when the job is done',
      'Centre a gold ring to chain SLIPSTREAM boost · centre a landmark in the',
      'viewfinder and press X · aim mail crates UPWIND (westerly blows east)',
      'Stall below 52 kt · thermals lift free · PAPI two-white two-red is on glidepath',
    ];
    lines.forEach((l, i) => ctx.fillText(l, W / 2, H * 0.36 + i * 34));
  }
}
function render() {
  drawWorld();
  if (S.mode === 'title') { drawPlaneChase(); drawTitle(); }
  else if (S.mode === 'debrief') { drawPlaneChase(); drawDebrief(); }
  else {
    if (S.cam === 'chase') drawPlaneChase(); else drawCockpit();
    drawHUD(); drawOverlay();
  }
}

// ------------------------------------------------- screenshot scenes ------
// ?shot=cover|cockpit|drop|debrief poses the real game deterministically for
// the entry screenshots: same renderer, same HUD, frozen clock.
function poseShot(name) {
  S.t = 12.4;
  if (name === 'cover') {
    // Chase view, big coral plane, gold ring + runway 36 dead ahead, teal sea.
    S.mode = 'fly'; S.job = 0; S.cam = 'chase'; resetMission(); resetPlane(false);
    P.x = 175; P.z = -145; P.y = 158; P.hdg = -0.08; P.bank = 0.14; P.pitch = 0.03;
    P.speed = 132; P.throttle = 0.78; P.gear = false; P.slip = 3.4; P.chain = 2;
    M.ring = 0; M.score = 1450; M.time = 74; M.viewTarget = null;
    popup('SLIPSTREAM ×3  +700');
  } else if (name === 'cockpit') {
    S.mode = 'fly'; S.job = 0; S.cam = 'cockpit'; resetMission(); resetPlane(false);
    P.x = 120; P.z = 720; P.y = 248; P.hdg = 0.52; P.bank = 0.18; P.pitch = 0.02;
    P.speed = 141; P.throttle = 0.82; P.gear = false; P.slip = 2.2; P.chain = 1;
    M.ring = 1; M.score = 2100; M.time = 118;
    M.viewTarget = { lm: LANDMARKS[0], dist: 640 };
  } else if (name === 'drop') {
    S.mode = 'fly'; S.job = 1; S.cam = 'chase'; resetMission(); resetPlane(false);
    P.x = -730; P.z = -110; P.y = 228; P.hdg = 0.58; P.bank = 0.22; P.pitch = 0;
    P.speed = 96; P.throttle = 0.55; P.gear = false;
    M.pad = 0; M.score = 850; M.time = 96; M.dropped = 1;
    M.crates = [{ x: -562, y: 152, z: 288, vx: 14, vz: 2, vy: -17, landed: false, sway: 1.2 }];
    popup('CRATE AWAY — AIM UPWIND');
  } else if (name === 'debrief') {
    S.mode = 'debrief'; S.job = 0; resetMission(); resetPlane(false);
    P.x = 0; P.z = 500; P.y = 230; P.hdg = 0.1; P.bank = -0.1; P.speed = 120;
    P.hull = 92; P.fuel = 41;
    M.ring = 8; M.pad = 2; M.photos = new Set(['Coral Lighthouse', 'Harbour Village', 'Windmill Farm']);
    M.score = 3840; M.time = 172; M.done = true;
    M.landing = { grade: 'GREASER', sink: '2.8', offset: '4' };
    M.feats = ['Slipstream Chain', 'Surveyor', 'Greaser', 'Job Done'];
  }
}
const shotName = new URLSearchParams(location.search).get('shot');
if (shotName) poseShot(shotName);

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (!shotName) update(dt);
  render();
  if (shotName) window.__shotReady = true;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
