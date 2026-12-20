// flight-model.js — how Kestrel flies: throttle and drag, lift and the
// stall, banked coordinated turns, ground effect, PAPI glidepath maths and
// the graded touchdown. The model rewards discipline: hang her on the prop
// and she mushes; bank without back-pressure and the nose drops.

import { clamp, lerp, wrapAngle, DEG } from './math-camera.js';
import { terrainHeight, runwayFrame, RUNWAY, thermalLift, windAt } from './world-archipelago.js';

export const STALL_SPEED = 23;      // m/s, about 45 kt
export const BEST_CLIMB = 34;
export const MAX_SPEED = 78;

// A fresh aeroplane, airborne over the home island heading east into the
// sunrise — every job starts flying, because the dawn will not wait.
export function freshPlane(refit) {
  return {
    x: -1750, y: 330, z: 120,
    heading: Math.PI / 2,          // east, runway 09 direction
    pitch: 0.02, bank: 0,
    speed: 46,                     // m/s
    vy: 0,
    throttle: 0.72,
    gearDown: true,
    fuel: refit === 'tank' ? 1.35 : 1.0,
    hull: refit === 'hull' ? 1.25 : 1.0,
    onGround: false,
    crashed: false,
    ditched: false,
    stallWarn: false,
    buffet: 0,
    thermal: 0,
    gLoad: 1,
    bestLanding: null,
    landings: 0,
    airTime: 0,
  };
}

// Advance the aeroplane one step. input: {pitch, bank, throttleDelta}
// each in [-1, 1] (pitch +1 = pull, climb). Returns an events object the
// caller turns into sound, popups and score.
export function stepFlight(plane, input, dt, time, refit) {
  const events = {};
  if (plane.crashed) return events;
  plane.airTime += dt;

  // --- Controls: surfaces answer slower at low speed, briskly at cruise.
  const authority = clamp(plane.speed / 42, 0.35, 1.15);
  const pitchRate = 0.55 * authority;
  plane.pitch = clamp(plane.pitch + input.pitch * pitchRate * dt, -0.62, 0.58);
  const targetBank = input.bank * 1.05;                    // ~60 degrees max
  plane.bank = lerp(plane.bank, targetBank, clamp(dt * 3.4 * authority, 0, 1));
  if (Math.abs(input.bank) < 0.02) {
    plane.bank = lerp(plane.bank, 0, clamp(dt * 1.6, 0, 1)); // dihedral
  }
  plane.throttle = clamp(plane.throttle + input.throttleDelta * dt * 0.55, 0, 1);

  // --- Engine, drag and gravity along the flight path.
  const slick = refit === 'prop' ? 1.12 : 1.0;
  const thrust = plane.fuel > 0 ? plane.throttle * 7.4 * slick : 0;
  const dragK = plane.gearDown ? 0.00245 : 0.00185;
  const drag = dragK * plane.speed * plane.speed;
  const gravityAlong = -9.81 * Math.sin(plane.pitch);
  plane.speed = clamp(
    plane.speed + (thrust - drag + gravityAlong) * dt,
    9, MAX_SPEED * slick,
  );

  // --- Lift and the stall. Below stall speed the wing lets go: nose drops,
  // buffet shakes the airframe, and sink builds until speed returns.
  const liftRatio = clamp((plane.speed / STALL_SPEED) ** 2, 0, 1.6);
  const wasStalling = plane.stallWarn;
  plane.stallWarn = plane.speed < STALL_SPEED + 2.5 && !plane.onGround;
  plane.buffet = plane.stallWarn
    ? clamp((STALL_SPEED + 2.5 - plane.speed) / 8, 0, 1)
    : Math.max(0, plane.buffet - dt * 2);
  if (plane.stallWarn && !wasStalling) events.stallStart = true;
  if (plane.speed < STALL_SPEED) {
    plane.pitch = lerp(plane.pitch, -0.28, clamp(dt * 1.8, 0, 1));
  }

  // --- Banked turn: heading change from bank and speed, load factor from
  // the bank, and a nose-drop in steep turns unless the pilot pulls.
  const turnRate = (9.81 * Math.tan(clamp(plane.bank, -1.1, 1.1)))
    / Math.max(plane.speed, 16);
  plane.heading = wrapAngle(plane.heading + turnRate * dt);
  plane.gLoad = 1 / Math.max(0.45, Math.cos(plane.bank));

  // --- Vertical speed: flight-path climb, stall sink, thermal lift and a
  // cushion of ground effect in the last wingspan before touchdown.
  const ground = terrainHeight(plane.x, plane.z);
  const agl = plane.y - Math.max(ground, 0);
  plane.thermal = thermalLift(plane.x, plane.y, plane.z);
  let vy = plane.speed * Math.sin(plane.pitch) * clamp(liftRatio, 0.25, 1);
  vy -= (1 - clamp(liftRatio, 0, 1)) * 7.5;               // stall sink
  vy -= Math.max(0, Math.abs(plane.bank) - 0.45) * 3.2;   // steep-turn sink
  vy += plane.thermal;
  if (agl < 14 && vy < 0) vy *= lerp(0.45, 1, clamp(agl / 14, 0, 1));
  plane.vy = lerp(plane.vy, vy, clamp(dt * 3.2, 0, 1));

  // --- Move through the air, plus the dawn westerly pushing the track.
  const wind = windAt(time);
  const vx = Math.sin(plane.heading) * plane.speed * Math.cos(plane.pitch);
  const vz = Math.cos(plane.heading) * plane.speed * Math.cos(plane.pitch);
  plane.x += (vx + wind.x * 0.35) * dt;
  plane.z += (vz + wind.z * 0.35) * dt;
  plane.y += plane.vy * dt;
  plane.y = Math.min(plane.y, 2400);

  // --- Fuel: cruise sips, full throttle gulps. The rescue clock is this.
  if (plane.fuel > 0) {
    plane.fuel = Math.max(0, plane.fuel - dt * (0.0016 + plane.throttle * 0.0038));
    if (plane.fuel === 0) events.fuelEmpty = true;
  }

  // --- Ground contact: landing, scrape, ditching or a proper arrival.
  const surface = Math.max(terrainHeight(plane.x, plane.z), 0);
  if (plane.y <= surface + 2.2 && plane.vy <= 1.5) {
    handleTouchdown(plane, surface, events);
  } else if (plane.y < surface + 2.2) {
    plane.y = surface + 2.2;
  }
  if (plane.onGround) {
    // Roll-out: brakes are the throttle pulled right back.
    plane.speed = Math.max(0, plane.speed - dt * (plane.throttle < 0.08 ? 9 : 3.2));
    plane.y = surface + 2.2;
    plane.vy = 0;
    plane.pitch = lerp(plane.pitch, 0.03, clamp(dt * 4, 0, 1));
    plane.bank = lerp(plane.bank, 0, clamp(dt * 4, 0, 1));
    if (plane.speed > 26 && plane.throttle > 0.75) {
      plane.onGround = false;                              // touch and go
      plane.y += 3;
      events.liftOff = true;
    }
  }
  events.agl = agl;
  events.wind = wind;
  return events;
}

// Grade a touchdown on sink, centreline, speed and alignment, and decide
// what it costs the hull. A greaser on the numbers is the whole game.
function handleTouchdown(plane, surface, events) {
  const frame = runwayFrame(plane.x, plane.z);
  const sink = -plane.vy;
  const headingErr = Math.abs(wrapAngle(plane.heading - RUNWAY.heading));
  const headingErrBack = Math.abs(wrapAngle(plane.heading + RUNWAY.heading));
  const aligned = Math.min(headingErr, headingErrBack);
  const overSea = terrainHeight(plane.x, plane.z) < 0.5;

  if (overSea) {
    plane.ditched = true;
    plane.crashed = plane.speed > 34 || sink > 4;
    plane.hull = Math.max(0, plane.hull - (plane.crashed ? 0.85 : 0.45));
    plane.onGround = true;
    events.ditched = true;
    return;
  }

  const onStrip = frame.onStrip;
  const roughField = !onStrip;
  let damage = 0;
  if (!plane.gearDown) damage += 0.34;                     // belly landing
  if (sink > 3.4) damage += (sink - 3.4) * 0.16;          // dropped her in
  if (roughField) damage += 0.16 + plane.speed * 0.002;   // farmer's field
  if (Math.abs(plane.bank) > 0.32) damage += 0.18;        // wingtip scrape
  if (plane.speed > 52) damage += (plane.speed - 52) * 0.01;

  const grade = gradeLanding({ sink, across: frame.across, speed: plane.speed, aligned, onStrip, gearDown: plane.gearDown });
  plane.hull = Math.max(0, plane.hull - damage);
  plane.onGround = true;
  plane.y = surface + 2.2;
  plane.landings += 1;
  if (!plane.bestLanding || grade.score > plane.bestLanding.score) {
    plane.bestLanding = { ...grade, sink, across: frame.across, speed: plane.speed };
  }
  events.touchdown = { ...grade, sink, across: frame.across, onStrip, damage };
  if (plane.hull <= 0 || sink > 8.5) {
    plane.crashed = true;
    events.crashed = true;
  }
}

// Landing grades from GREASER down to ARRIVAL, scored out of 1000.
export function gradeLanding({ sink, across, speed, aligned, onStrip, gearDown }) {
  let score = 1000;
  score -= Math.max(0, sink - 0.7) * 150;
  score -= Math.abs(across) * 5.5;
  score -= Math.max(0, speed - 34) * 11;
  score -= aligned / DEG * 9;
  if (!onStrip) score -= 420;
  if (!gearDown) score -= 380;
  score = Math.round(clamp(score, 0, 1000));
  const label = score >= 880 ? 'GREASER'
    : score >= 720 ? 'SMOOTH'
      : score >= 540 ? 'FIRM'
        : score >= 340 ? 'HEAVY'
          : 'ARRIVAL';
  return { score, label };
}

// PAPI glidepath for runway 09: four lamps beside the threshold. Two white
// two red is on the 3-degree profile; all white is high, all red is low.
export function papiState(plane) {
  // Threshold at the west end; approach comes from negative x heading east.
  const thresholdX = RUNWAY.x - RUNWAY.length / 2 + 90;
  const dist = thresholdX - plane.x;
  if (dist < 60 || dist > 5200 || Math.abs(plane.z - RUNWAY.z) > 900) return null;
  const idealY = RUNWAY.elevation + Math.tan(3 * DEG) * dist;
  const err = plane.y - idealY;
  const whites = err > 26 ? 4 : err > 9 ? 3 : err > -9 ? 2 : err > -26 ? 1 : 0;
  return { whites, err, dist, onProfile: whites === 2 };
}

// How far the nose is from pointing at a target, for objective arrows.
export function bearingTo(plane, tx, tz) {
  const want = Math.atan2(tx - plane.x, tz - plane.z);
  return {
    bearing: want,
    offBy: wrapAngle(want - plane.heading),
    dist: Math.hypot(tx - plane.x, tz - plane.z),
  };
}
