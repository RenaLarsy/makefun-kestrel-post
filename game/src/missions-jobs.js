// missions-jobs.js — the four dawn jobs and their scoring: Ring Run against
// the par clock, Mail Drop with wind-drifted parachute crates, Dawn Rescue
// (circle the flare, then land before the tank runs dry) and Free Flight
// sightseeing. Each job is a small state machine the main loop ticks.

import { clamp, formatClock } from './math-camera.js';
import { VILLAGE, LIGHTHOUSE, BOAT, RUNWAY, terrainHeight, windAt, LANDMARKS } from './world-archipelago.js';
import { bearingTo } from './flight-model.js';

export const JOBS = [
  {
    id: 'rings', key: '1', title: 'RING RUN', icon: '◎',
    blurb: 'Thread 8 gold rings around the islands.',
    detail: 'Par 3:20 · dead-centre passes and fast splits score more.',
    colour: '#ffb52e',
  },
  {
    id: 'mail', key: '2', title: 'MAIL DROP', icon: '✉',
    blurb: 'Parachute crates onto 3 painted pads.',
    detail: 'SPACE to drop · low and slow, aim upwind of the dawn westerly.',
    colour: '#ff7a59',
  },
  {
    id: 'rescue', key: '3', title: 'DAWN RESCUE', icon: '✚',
    blurb: 'Find the flare, circle her twice, land home.',
    detail: 'Fuel is the clock · a graded landing on 09 finishes the job.',
    colour: '#4fd1a5',
  },
  {
    id: 'free', key: '4', title: 'FREE FLIGHT', icon: '✈',
    blurb: 'The whole archipelago, no clock.',
    detail: 'Buzz 6 landmarks, ride thermals, grease a landing.',
    colour: '#5db9f5',
  },
];

// The ring course: a sunrise circuit — over Dawnwick, out to the lighthouse,
// down past Gull Rock, home over the farm and back to the strip.
export const RINGS = [
  { x: -900, y: 300, z: 520, r: 62 },
  { x: 500, y: 360, z: 1150, r: 58 },
  { x: 2050, y: 330, z: 1450, r: 58 },
  { x: 3350, y: 430, z: 1550, r: 64 },
  { x: 3600, y: 320, z: -500, r: 58 },
  { x: 2900, y: 380, z: -2050, r: 62 },
  { x: 950, y: 300, z: -2750, r: 58 },
  { x: -350, y: 260, z: -900, r: 66 },
];
export const RING_PAR = 200; // seconds

// Mail pads: village green, lighthouse point, south farm.
export const PADS = [
  { name: 'Dawnwick green', x: VILLAGE.x, z: VILLAGE.z, r: 85 },
  { name: 'Lighthouse point', x: LIGHTHOUSE.x - 260, z: LIGHTHOUSE.z - 190, r: 85 },
  { name: 'South Farm', x: 900, z: -2900, r: 85 },
];

export function startJob(jobId) {
  const base = {
    id: jobId, score: 0, time: 0, done: false, failed: false,
    message: '', messageUntil: 0, feats: [], splits: [],
  };
  if (jobId === 'rings') {
    return { ...base, next: 0, lastSplitAt: 0, centred: 0, prevDist: 1e9 };
  }
  if (jobId === 'mail') {
    return { ...base, next: 0, cratesLeft: 6, crates: [], delivered: [] };
  }
  if (jobId === 'rescue') {
    return { ...base, phase: 'find', circled: 0, lastBearing: null, marked: false };
  }
  return { ...base, seen: new Set(), thermalTime: 0 };
}

// The current objective point + banner text, for the HUD arrow, the route
// ribbon and the minimap. One source of truth for "where next".
export function objective(job, plane) {
  if (!job) return null;
  if (job.id === 'rings' && job.next < RINGS.length) {
    const r = RINGS[job.next];
    return { x: r.x, y: r.y, z: r.z, label: `RING ${job.next + 1} / ${RINGS.length}`, colour: '#ffb52e' };
  }
  if (job.id === 'mail' && job.next < PADS.length) {
    const p = PADS[job.next];
    return { x: p.x, y: terrainHeight(p.x, p.z) + 6, z: p.z, label: `DROP · ${p.name.toUpperCase()}`, colour: '#ff7a59' };
  }
  if (job.id === 'rescue') {
    if (job.phase !== 'home') {
      return { x: BOAT.x, y: 40, z: BOAT.z, label: job.phase === 'find' ? 'FIND THE FLARE' : 'CIRCLE HER LOW', colour: '#ff5a4e' };
    }
    return { x: RUNWAY.x, y: RUNWAY.elevation, z: RUNWAY.z, label: 'LAND ON RUNWAY 09', colour: '#4fd1a5' };
  }
  if (job.id === 'free') {
    const left = LANDMARKS.find((l) => !job.seen.has(l.name));
    if (left) return { x: left.x, y: 260, z: left.z, label: `BUZZ ${left.name.toUpperCase()}`, colour: '#5db9f5' };
    return { x: RUNWAY.x, y: RUNWAY.elevation, z: RUNWAY.z, label: 'HOME STRIP 09/27', colour: '#5db9f5' };
  }
  return null;
}

function say(job, text, time, hold = 2.6) {
  job.message = text;
  job.messageUntil = time + hold;
}

function feat(job, name) {
  if (!job.feats.includes(name)) job.feats.push(name);
}

// Tick the active job. Returns popup events [{text, kind}] for split times,
// bullseyes and the like; mutates job score/state.
export function tickJob(job, plane, dt, time) {
  const popups = [];
  if (!job || job.done) return popups;
  job.time += dt;

  if (job.id === 'rings') tickRings(job, plane, time, popups);
  else if (job.id === 'mail') tickMail(job, plane, dt, time, popups);
  else if (job.id === 'rescue') tickRescue(job, plane, dt, time, popups);
  else tickFree(job, plane, dt, time, popups);
  return popups;
}

function tickRings(job, plane, time, popups) {
  const ring = RINGS[job.next];
  if (!ring) return;
  const dist = Math.hypot(plane.x - ring.x, plane.y - ring.y, plane.z - ring.z);
  // A pass is the moment of closest approach inside the hoop: distance
  // stops shrinking while the plane is within the ring radius.
  if (dist < ring.r && dist > job.prevDist && job.prevDist < ring.r) {
    const centre = clamp(1 - job.prevDist / ring.r, 0, 1);
    const split = job.time - job.lastSplitAt;
    job.lastSplitAt = job.time;
    job.splits.push(split);
    const points = Math.round(600 + centre * 900 + Math.max(0, 26 - split) * 22);
    job.score += points;
    if (centre > 0.82) { job.centred += 1; feat(job, 'Dead-centre ring'); }
    popups.push({
      text: centre > 0.82 ? `DEAD CENTRE  +${points}` : `RING ${job.next + 1}  +${points}`,
      sub: `split ${formatClock(split)}`,
      kind: 'gold',
    });
    job.next += 1;
    job.prevDist = 1e9;
    if (job.next >= RINGS.length) {
      const underPar = Math.max(0, RING_PAR - job.time);
      job.score += Math.round(underPar * 14);
      job.done = true;
      say(job, `COURSE COMPLETE · ${formatClock(job.time)}`, time, 6);
      if (underPar > 0) feat(job, 'Under par');
      if (job.centred >= 4) feat(job, 'Sharpshooter');
      popups.push({ text: 'COURSE COMPLETE', sub: `${formatClock(job.time)} · par ${formatClock(RING_PAR)}`, kind: 'gold' });
    }
    return;
  }
  job.prevDist = dist;
  // Flew well past without threading it: nudge, do not punish.
  if (dist > 1500 && job.time > 4) say(job, 'Ring is behind you — bank round', time, 1.2);
}

function tickMail(job, plane, dt, time, popups) {
  // Crates under canopy: fall at a steady rate, drift with the westerly,
  // sway a little. Score lands when the crate does.
  for (const crate of job.crates) {
    if (crate.landed) continue;
    const wind = windAt(time);
    crate.vy = Math.max(crate.vy - 22 * dt, -7.5);
    crate.x += (crate.vx + wind.x * 0.85) * dt;
    crate.z += (crate.vz + wind.z * 0.85) * dt;
    crate.y += crate.vy * dt;
    crate.vx *= 1 - dt * 0.7;
    crate.vz *= 1 - dt * 0.7;
    crate.sway += dt * 2.2;
    const ground = Math.max(terrainHeight(crate.x, crate.z), 0);
    if (crate.y <= ground + 3) {
      crate.y = ground + 3;
      crate.landed = true;
      scoreCrate(job, crate, time, popups);
    }
  }
  if (job.next >= PADS.length) {
    job.done = true;
    say(job, 'ALL MAIL DELIVERED', time, 6);
    popups.push({ text: 'ALL MAIL DELIVERED', sub: `${job.delivered.length} pads served`, kind: 'coral' });
  } else if (job.cratesLeft === 0 && job.crates.every((c) => c.landed)) {
    job.done = true;
    job.failed = job.delivered.length === 0;
    say(job, 'OUT OF CRATES', time, 6);
  }
}

function scoreCrate(job, crate, time, popups) {
  const pad = PADS[crate.padIndex];
  const dist = Math.hypot(crate.x - pad.x, crate.z - pad.z);
  if (dist <= pad.r * 2.6) {
    const bull = clamp(1 - dist / pad.r, 0, 1);
    const points = Math.round(350 + bull * 1150 + crate.styleBonus);
    job.score += points;
    if (!job.delivered.includes(crate.padIndex)) job.delivered.push(crate.padIndex);
    if (dist < 18) feat(job, 'Bullseye drop');
    if (crate.releaseAgl < 130) feat(job, 'Low pass drop');
    popups.push({
      text: dist < 18 ? `BULLSEYE  +${points}` : `DELIVERED  +${points}`,
      sub: `${Math.round(dist)} m from the pad centre`,
      kind: 'coral',
    });
    if (crate.padIndex === job.next) job.next += 1;
  } else {
    popups.push({
      text: 'CRATE IN THE HEATHER',
      sub: `${Math.round(dist)} m short of ${pad.name}`,
      kind: 'grey',
    });
    say(job, 'Missed — aim further upwind, lower and slower', time, 3);
  }
}

// Release a crate from the mail hatch. Low-and-slow releases earn a style
// bonus because they are harder to judge and kinder to the post.
export function dropCrate(job, plane, time) {
  if (!job || job.id !== 'mail' || job.done || job.cratesLeft <= 0) return null;
  job.cratesLeft -= 1;
  const agl = plane.y - Math.max(terrainHeight(plane.x, plane.z), 0);
  const crate = {
    x: plane.x, y: plane.y - 4, z: plane.z,
    vx: Math.sin(plane.heading) * plane.speed * 0.82,
    vz: Math.cos(plane.heading) * plane.speed * 0.82,
    vy: plane.vy - 2,
    sway: 0, landed: false, padIndex: Math.min(job.next, PADS.length - 1),
    releaseAgl: agl,
    styleBonus: Math.round(clamp(220 - agl, 0, 160) + clamp(46 - plane.speed, 0, 20) * 6),
  };
  job.crates.push(crate);
  return crate;
}

function tickRescue(job, plane, dt, time, popups) {
  const toBoat = bearingTo(plane, BOAT.x, BOAT.z);
  if (job.phase === 'find') {
    if (toBoat.dist < 950) {
      job.phase = 'circle';
      say(job, 'THERE SHE IS — circle low, twice round', time, 4);
      popups.push({ text: 'FLARE SIGHTED', sub: 'circle low · 2 turns to mark her', kind: 'mint' });
    }
    return;
  }
  if (job.phase === 'circle') {
    const lowEnough = plane.y < 300;
    if (toBoat.dist < 750 && lowEnough) {
      const bearing = Math.atan2(plane.x - BOAT.x, plane.z - BOAT.z);
      if (job.lastBearing !== null) {
        let delta = bearing - job.lastBearing;
        while (delta > Math.PI) delta -= Math.PI * 2;
        while (delta < -Math.PI) delta += Math.PI * 2;
        job.circled += Math.abs(delta);
      }
      job.lastBearing = bearing;
      if (job.circled >= Math.PI * 4) {
        job.phase = 'home';
        job.marked = true;
        job.score += 2400;
        feat(job, 'Position marked');
        say(job, 'POSITION MARKED — get her home to runway 09', time, 5);
        popups.push({ text: 'POSITION MARKED  +2400', sub: 'now land on 09 before the tank dries', kind: 'mint' });
      }
    } else {
      job.lastBearing = null;
      if (toBoat.dist < 750 && !lowEnough) say(job, 'Lower — under 300 m to mark her', time, 1.4);
    }
    return;
  }
  // phase home: the landing itself is scored by the main loop, which knows
  // the touchdown grade; here we only watch the fuel clock run out.
  if (plane.fuel <= 0 && !plane.onGround) {
    say(job, 'TANK DRY — glide her in', time, 3);
  }
}

// Called by the main loop on any touchdown: rescue and free flight care.
export function onTouchdown(job, plane, touchdown, time) {
  const popups = [];
  if (!job || job.done) return popups;
  if (job.id === 'rescue' && job.phase === 'home' && touchdown.onStrip) {
    const fuelBonus = Math.round(plane.fuel * 1600);
    job.score += touchdown.score + fuelBonus;
    job.done = true;
    if (plane.fuel > 0.25) feat(job, 'Fuel to spare');
    if (touchdown.score >= 720) feat(job, 'Gentle homecoming');
    popups.push({
      text: 'RESCUE COMPLETE',
      sub: `${touchdown.label} landing · fuel bonus +${fuelBonus}`,
      kind: 'mint',
    });
    say(job, 'RESCUE COMPLETE', time, 6);
  }
  if (job.id === 'free' && touchdown.onStrip && touchdown.score >= 720) {
    feat(job, 'Greaser at home');
  }
  return popups;
}

function tickFree(job, plane, dt, time, popups) {
  for (const mark of LANDMARKS) {
    if (job.seen.has(mark.name)) continue;
    const d = Math.hypot(plane.x - mark.x, plane.z - mark.z);
    if (d < mark.r && plane.y < 700) {
      job.seen.add(mark.name);
      job.score += 500;
      popups.push({ text: `BUZZED ${mark.name.toUpperCase()}  +500`, sub: `${job.seen.size} / ${LANDMARKS.length} landmarks`, kind: 'sky' });
      if (job.seen.size === LANDMARKS.length) feat(job, 'Grand tour');
    }
  }
  if (plane.thermal > 0.4) {
    job.thermalTime += dt;
    if (job.thermalTime > 12) feat(job, 'Thermal rider');
  }
}

// Medal for the debrief stamp, from score bands per job.
export function medalFor(job) {
  if (!job) return '—';
  const bands = {
    rings: [9800, 7600, 5200],
    mail: [4300, 3200, 1900],
    rescue: [4600, 3600, 2400],
    free: [3000, 2000, 1000],
  }[job.id] || [3000, 2000, 1000];
  if (job.score >= bands[0]) return 'GOLD';
  if (job.score >= bands[1]) return 'SILVER';
  if (job.score >= bands[2]) return 'BRONZE';
  return job.done ? 'FLOWN' : '—';
}
