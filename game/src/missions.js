// missions.js — the three dawn jobs plus free flight. Each mission is a small
// state machine that watches the plane (and falling mail crates) and turns
// flying into score: Ring Run rewards throttle-and-turn discipline against the
// clock, Mail Drop rewards low-and-slow accuracy, Dawn Rescue makes fuel the
// clock. Scoring and debrief grades live here so the screens stay dumb.

import { clamp, dist2d, headingDelta } from './math3d.js';
import { MAIL_PADS, BOAT, RUNWAY } from './archipelago.js';
import { overRunway } from './flight-model.js';

// Eight rings threaded around the archipelago: climb out east, sweep the
// village island, dive the strait, round the peak shoulder, home over the sea.
export const RING_COURSE = [
  { x: 820, y: 150, z: 690, heading: 90 },
  { x: 1620, y: 210, z: 180, heading: 55 },
  { x: 1980, y: 165, z: -620, heading: 345 },
  { x: 1180, y: 250, z: -1180, heading: 290 },
  { x: 180, y: 320, z: -1420, heading: 262 },
  { x: -880, y: 380, z: -1080, heading: 235 },
  { x: -1420, y: 260, z: -160, heading: 178 },
  { x: -980, y: 150, z: 620, heading: 118 },
];
export const RING_RADIUS = 46;

export const MISSIONS = [
  {
    id: 'rings', name: 'RING RUN', tag: '8 rings · beat the par',
    brief: 'Thread all eight dawn rings in order. Par 3:20 — every second under is gold.',
    par: 200,
  },
  {
    id: 'mail', name: 'MAIL DROP', tag: '3 pads · low & slow',
    brief: 'Drop a crate (SPACE) onto each painted pad. Low and slow drops score best.',
    par: 0,
  },
  {
    id: 'rescue', name: 'DAWN RESCUE', tag: 'flare · circle · land',
    brief: 'Find the stranded boat flare, circle her low twice, then land home before the tank runs dry.',
    par: 0,
  },
  {
    id: 'free', name: 'FREE FLIGHT', tag: 'the whole archipelago',
    brief: 'No clock, no cargo. Chase the sunrise, grease a landing, buzz the lighthouse.',
    par: 0,
  },
];

export function createMissionState(id) {
  return {
    id,
    started: false,       // clock runs from first liftoff
    elapsed: 0,
    complete: false,
    failed: false,
    score: 0,
    message: '',
    messageUntil: 0,
    // rings
    nextRing: 0,
    ringSplits: [],
    // mail
    cratesAboard: id === 'mail' ? 6 : 0,
    padsDone: {},         // padId -> best score
    // rescue
    phase: 'find',        // find -> circle -> return -> done
    circles: 0,
    circleSweep: 0,       // accumulated degrees of bearing change around the boat
    lastBoatBearing: null,
    // landing bookkeeping for the debrief
    bestLanding: null,
    landings: 0,
  };
}

export function missionObjective(m) {
  if (m.complete) return 'Job done — land her gently or press ENTER';
  switch (m.id) {
    case 'rings':
      return m.nextRing < RING_COURSE.length
        ? `Ring ${m.nextRing + 1} of ${RING_COURSE.length} — follow the amber beacon`
        : 'All rings! Bring her home';
    case 'mail': {
      const done = Object.keys(m.padsDone).length;
      return done < MAIL_PADS.length
        ? `Pads delivered ${done}/${MAIL_PADS.length} · crates aboard ${m.cratesAboard} · SPACE drops`
        : 'All mail delivered!';
    }
    case 'rescue':
      return m.phase === 'find' ? 'Find the red flare east over the sea'
        : m.phase === 'circle' ? `Circle the boat low — ${m.circles}/2 turns done`
        : 'Marked! Land back on runway 09/27';
    default:
      return 'Free flight — ENTER for the title screen';
  }
}

// The world point the HUD beacon / minimap should point at, or null.
export function missionTarget(m, plane) {
  if (m.complete) return null;
  if (m.id === 'rings' && m.nextRing < RING_COURSE.length) {
    const r = RING_COURSE[m.nextRing];
    return { x: r.x, y: r.y, z: r.z, label: `RING ${m.nextRing + 1}` };
  }
  if (m.id === 'mail') {
    let best = null, bestD = Infinity;
    for (const pad of MAIL_PADS) {
      if (m.padsDone[pad.id]) continue;
      const d = dist2d(plane.pos[0], plane.pos[2], pad.x, pad.z);
      if (d < bestD) { bestD = d; best = pad; }
    }
    return best ? { x: best.x, y: 30, z: best.z, label: best.name.toUpperCase() } : null;
  }
  if (m.id === 'rescue') {
    if (m.phase === 'return') return { x: 0, y: RUNWAY.y + 40, z: RUNWAY.z, label: 'HOME STRIP' };
    return { x: BOAT.x, y: 26, z: BOAT.z, label: 'STRANDED BOAT' };
  }
  return null;
}

function say(m, text, now, hold = 3.2) {
  m.message = text;
  m.messageUntil = now + hold;
}

// Per-frame mission logic. `now` is mission elapsed seconds (for messages).
// Returns event strings the game turns into sounds / banners.
export function updateMission(m, plane, dt, now) {
  const events = [];
  if (!plane.onGround && !m.started && !plane.crashed) {
    m.started = true;
    say(m, m.id === 'free' ? 'Airborne — the archipelago is yours' : 'Airborne — clock running!', now);
  }
  if (m.started && !m.complete && !plane.crashed) m.elapsed += dt;

  if (m.id === 'rings' && m.nextRing < RING_COURSE.length && !plane.onGround) {
    const ring = RING_COURSE[m.nextRing];
    const d = Math.hypot(plane.pos[0] - ring.x, plane.pos[1] - ring.y, plane.pos[2] - ring.z);
    if (d < RING_RADIUS) {
      // Centre bonus: dead-centre passes are worth more than edge scrapes.
      const centreBonus = Math.round(clamp(1 - d / RING_RADIUS, 0, 1) * 60);
      m.score += 100 + centreBonus;
      m.ringSplits.push(m.elapsed);
      m.nextRing++;
      events.push('ring');
      if (m.nextRing >= RING_COURSE.length) {
        const par = MISSIONS[0].par;
        const timeBonus = Math.round(clamp((par - m.elapsed) * 4, -200, 600));
        m.score += timeBonus;
        m.complete = true;
        say(m, `Course clear in ${formatTime(m.elapsed)}!`, now, 6);
        events.push('complete');
      } else {
        say(m, `Ring ${m.nextRing} clear  +${100 + centreBonus}`, now);
      }
    }
  }

  if (m.id === 'rescue' && !plane.onGround) {
    const dBoat = dist2d(plane.pos[0], plane.pos[2], BOAT.x, BOAT.z);
    if (m.phase === 'find' && dBoat < 420) {
      m.phase = 'circle';
      say(m, 'There she is — circle low, twice round', now, 4.5);
      events.push('found-boat');
    }
    if (m.phase === 'circle') {
      const bearing = Math.atan2(plane.pos[0] - BOAT.x, -(plane.pos[2] - BOAT.z)) * 180 / Math.PI;
      if (m.lastBoatBearing !== null && dBoat < 520 && plane.pos[1] < 170) {
        m.circleSweep += Math.abs(headingDelta(m.lastBoatBearing, bearing));
        const turns = Math.floor(m.circleSweep / 340);
        if (turns > m.circles) {
          m.circles = turns;
          m.score += 250;
          events.push('circle');
          say(m, m.circles >= 2 ? 'Position marked — head home!' : 'One turn logged — once more', now, 4);
          if (m.circles >= 2) m.phase = 'return';
        }
      }
      m.lastBoatBearing = bearing;
    }
  }
  return events;
}

// A mail crate touched down. Score by distance to pad centre, with a bonus for
// the low-and-slow release the brief asked for. Returns the debrief line.
export function scoreCrateLanding(m, crate, now) {
  let bestPad = null, bestD = Infinity;
  for (const pad of MAIL_PADS) {
    const d = dist2d(crate.pos[0], crate.pos[2], pad.x, pad.z);
    if (d < bestD) { bestD = d; bestPad = pad; }
  }
  if (!bestPad || bestD > bestPad.r * 2.6) {
    say(m, 'Crate in the rough — the goats will read the post', now, 3.6);
    return { scored: false, pad: bestPad, distance: bestD };
  }
  const accuracy = clamp(1 - bestD / (bestPad.r * 1.7), 0, 1);
  const lowSlow = clamp(1 - Math.abs(crate.releaseSpeed - 34) / 46, 0, 1) *
    clamp(1 - Math.max(0, crate.releaseAlt - 70) / 260, 0, 1);
  const points = Math.round(120 + accuracy * 380 + lowSlow * 150);
  const previous = m.padsDone[bestPad.id] || 0;
  if (points > previous) {
    m.score += points - previous;
    m.padsDone[bestPad.id] = points;
  }
  const done = Object.keys(m.padsDone).length;
  say(m, `${bestPad.name}: ${Math.round(bestD)} m from centre  +${points}`, now, 4);
  if (done >= MAIL_PADS.length && !m.complete) {
    m.complete = true;
    say(m, 'All three pads delivered — postmistress will be pleased', now, 6);
    return { scored: true, pad: bestPad, distance: bestD, points, completedNow: true };
  }
  return { scored: true, pad: bestPad, distance: bestD, points };
}

// Touchdown bookkeeping: best landing feeds the debrief, and the rescue only
// completes when she is stopped (or rolling slowly) back on the home strip.
export function noteTouchdown(m, plane, graded, now) {
  m.landings++;
  if (!m.bestLanding || graded.score > m.bestLanding.score) m.bestLanding = graded;
  if (m.id === 'rescue' && m.phase === 'return' && graded.onStrip && !m.complete) {
    m.complete = true;
    const fuelBonus = Math.round(plane.fuel * 3);
    m.score += 300 + fuelBonus + graded.score * 2;
    say(m, `Home safe — fuel bonus +${fuelBonus}`, now, 6);
    return 'complete';
  }
  if (m.id !== 'free' && m.complete) m.score += 0; // landing after completion is pride only
  return null;
}

// Final grade for the debrief panel, blending mission score, hull and landing.
export function debriefGrade(m, plane) {
  if (plane.crashed) return { grade: '—', title: 'The Kestrel is down', lines: [] };
  const landing = m.bestLanding ? m.bestLanding.score : 0;
  const total = m.score + landing * 2 + Math.round(plane.hull);
  const grade = m.id === 'free'
    ? (landing >= 90 ? 'S' : landing >= 75 ? 'A' : landing >= 55 ? 'B' : 'C')
    : total >= 1500 ? 'S' : total >= 1150 ? 'A' : total >= 800 ? 'B' : total >= 450 ? 'C' : 'D';
  const title = {
    S: 'Postmistress\'s pride', A: 'A fine dawn\'s work', B: 'Delivered, mostly tidy',
    C: 'The mail got there. Eventually', D: 'Rough morning at the office',
  }[grade];
  return { grade, title, total };
}

export function formatTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export { overRunway };
