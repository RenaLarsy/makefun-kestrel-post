// flight-model.js — how the mail plane flies: throttle, lift and stall, drag,
// coordinated turns from bank, ground effect, take-off, landing quality and
// crash states. Deliberately readable physics: every number a pilot feels is
// named here, and stepFlight() reports events (touchdown, scrape, crash) that
// the missions and debrief turn into scores.

import { clamp, lerp, wrapHeading, headingDelta, attitudeBasis, DEG } from './math3d.js';
import { terrainHeight, RUNWAY } from './archipelago.js';

export const PLANE = {
  stallSpeed: 21,        // m/s, below this the wing stops holding her up
  rotateSpeed: 25,        // m/s to lift off the strip
  maxSpeed: 86,           // m/s in a dive, drag-limited
  cruiseSpeed: 52,
  maxThrottleAccel: 11.5, // m/s^2 of thrust at full throttle, sea level
  fuelBurnPerSec: 0.42,   // % of tank per second at full throttle
  gearDrag: 0.16,         // extra drag fraction with the gear down
  flaplessApproach: 33,   // m/s, a sane final-approach speed
};

export function createPlaneState(spawn = {}) {
  return {
    pos: spawn.pos ? [...spawn.pos] : [RUNWAY.x1 + 60, RUNWAY.y + 2.2, RUNWAY.z],
    heading: spawn.heading ?? 90,
    pitch: spawn.pitch ?? 0,
    roll: spawn.roll ?? 0,
    speed: spawn.speed ?? 0,
    throttle: spawn.throttle ?? 0,
    fuel: spawn.fuel ?? 100,
    hull: spawn.hull ?? 100,
    gearDown: spawn.gearDown ?? true,
    onGround: spawn.onGround ?? true,
    vspeed: 0,          // m/s, positive climbing
    stalled: false,
    crashed: false,
    crashReason: '',
    propAngle: 0,
    groundRoll: 0,      // metres rolled since touchdown (for debrief)
    airTime: 0,
  };
}

// Height above the surface directly below (terrain or sea, whichever is higher).
export function heightAboveGround(plane) {
  return plane.pos[1] - Math.max(0, terrainHeight(plane.pos[0], plane.pos[2]));
}
export function altitudeFeet(plane) { return Math.round(plane.pos[1] * 3.281); }
export function speedKnots(plane) { return Math.round(plane.speed * 1.944); }

// Is the plane over the runway rectangle (with a little margin)?
export function overRunway(plane, margin = 0) {
  return plane.pos[0] > RUNWAY.x1 - margin && plane.pos[0] < RUNWAY.x2 + margin &&
    Math.abs(plane.pos[2] - RUNWAY.z) < RUNWAY.width / 2 + margin;
}

// Grade a touchdown from sink rate, centreline offset, speed and alignment.
// Returns { grade: 'S'|'A'|'B'|'C'|'D', label, score 0..100, damage }.
export function gradeTouchdown(plane, sinkRate) {
  const centreOffset = Math.abs(plane.pos[2] - RUNWAY.z);
  const alignErr = Math.min(Math.abs(headingDelta(plane.heading, 90)),
    Math.abs(headingDelta(plane.heading, 270)));
  const onStrip = overRunway(plane, 6);
  let score = 100;
  score -= clamp((sinkRate - 0.7) * 16, 0, 55);          // greased vs thumped
  score -= clamp((centreOffset - 2) * 1.6, 0, 26);       // centreline discipline
  score -= clamp((plane.speed - 36) * 1.1, 0, 22);       // arriving hot
  score -= clamp((alignErr - 4) * 1.4, 0, 24);           // crabbed / skewed
  if (!onStrip) score = Math.min(score, 34);              // field landing
  if (!plane.gearDown) score = Math.min(score, 18);       // belly landing
  score = clamp(Math.round(score), 0, 100);
  const grade = score >= 92 ? 'S' : score >= 80 ? 'A' : score >= 64 ? 'B' : score >= 45 ? 'C' : 'D';
  const label = !plane.gearDown ? 'Belly landing!'
    : !onStrip ? 'Down in the rough'
    : sinkRate < 0.9 ? 'Greaser — barely a chirp'
    : sinkRate < 2.2 ? 'Firm, honest touchdown'
    : sinkRate < 4 ? 'Thump. The mail felt that'
    : 'Arrival, not a landing';
  const damage = clamp((sinkRate - 2.6) * 9, 0, 46) + (!plane.gearDown ? 26 : 0) + (!onStrip ? 6 : 0);
  return { grade, label, score, damage, centreOffset, alignErr, onStrip, sinkRate };
}

// Advance the plane one step. input = { pitch: -1..1 (pull +), roll: -1..1,
// throttleDelta: per-second }. Returns a list of event objects for the game.
export function stepFlight(plane, input, dt) {
  const events = [];
  if (plane.crashed) return events;
  plane.propAngle += dt * (4 + plane.throttle * 46) * (plane.fuel > 0 ? 1 : 0.25);

  // Throttle lever and fuel burn: full power drinks, idle sips. Running the
  // tank dry kills the engine — glide home or put her down somewhere soft.
  plane.throttle = clamp(plane.throttle + input.throttleDelta * dt, 0, 1);
  if (plane.fuel > 0) {
    plane.fuel = Math.max(0, plane.fuel - PLANE.fuelBurnPerSec * (0.12 + plane.throttle) * dt);
    if (plane.fuel === 0) events.push({ type: 'fuel-empty' });
  }
  const enginePower = plane.fuel > 0 ? plane.throttle : 0;

  // --- attitude ------------------------------------------------------------
  const authority = clamp(plane.speed / 34, 0.25, 1); // sloppy controls when slow
  if (!plane.onGround) {
    const targetRoll = input.roll * 58;
    plane.roll = lerp(plane.roll, targetRoll, 1 - Math.exp(-dt * 3.4));
    if (Math.abs(input.roll) < 0.05) plane.roll = lerp(plane.roll, 0, 1 - Math.exp(-dt * 1.1));
    plane.pitch = clamp(plane.pitch + input.pitch * 34 * authority * dt, -38, 34);
    if (Math.abs(input.pitch) < 0.05) {
      // Gentle pitch stability toward the trimmed attitude for this speed.
      const trim = clamp((PLANE.cruiseSpeed - plane.speed) * 0.16, -6, 7);
      plane.pitch = lerp(plane.pitch, trim, 1 - Math.exp(-dt * 0.55));
    }
    // Coordinated turn: bank is what turns her, rate ~ g*tan(bank)/speed.
    const turnRate = (9.81 * Math.tan(plane.roll * DEG) / Math.max(plane.speed, 18)) / DEG;
    plane.heading = wrapHeading(plane.heading + clamp(turnRate, -26, 26) * dt);
    plane.airTime += dt;
  } else {
    plane.roll = lerp(plane.roll, 0, 1 - Math.exp(-dt * 6));
    // Nosewheel steering at taxi speed, rudder as she gathers pace.
    plane.heading = wrapHeading(plane.heading + input.roll * clamp(plane.speed * 0.55, 0, 17) * dt);
    const canRotate = plane.speed > PLANE.rotateSpeed;
    plane.pitch = clamp(plane.pitch + (canRotate ? input.pitch * 26 * dt : -plane.pitch * dt * 4), -4, 17);
  }

  // --- speed: thrust vs drag vs gravity along the flight path ---------------
  const dragK = 0.00155 * (1 + (plane.gearDown ? PLANE.gearDrag : 0) +
    Math.abs(plane.roll) * 0.004 + Math.max(0, plane.pitch) * 0.006);
  const thrust = enginePower * PLANE.maxThrottleAccel * clamp(1 - plane.speed / 130, 0.25, 1);
  const gravityAlongPath = -9.81 * Math.sin(plane.pitch * DEG) * (plane.onGround ? 0 : 0.82);
  let accel = thrust - dragK * plane.speed * plane.speed + gravityAlongPath;
  if (plane.onGround) accel -= plane.speed > 0.5 ? 1.15 : 0; // rolling resistance / brakes feel
  plane.speed = clamp(plane.speed + accel * dt, 0, PLANE.maxSpeed);
  if (plane.onGround && enginePower < 0.04 && plane.speed < 1.2) plane.speed = 0;

  // --- vertical: flight-path climb, lift deficit sink, ground effect --------
  const agl = heightAboveGround(plane);
  const wasStalled = plane.stalled;
  plane.stalled = !plane.onGround && plane.speed < PLANE.stallSpeed;
  if (plane.stalled && !wasStalled) events.push({ type: 'stall-start' });
  let vspeed = Math.sin(plane.pitch * DEG) * plane.speed;
  if (!plane.onGround) {
    const liftFrac = clamp(plane.speed / PLANE.stallSpeed, 0, 1);
    let sink = (1 - liftFrac * liftFrac) * 9;             // mushy, then dropping
    if (agl < 16) sink *= 0.28 + (agl / 16) * 0.72;        // ground effect cushion
    if (plane.pitch > 16 && plane.speed < 36) sink += (plane.pitch - 16) * 0.22; // hanging on the prop
    vspeed -= sink;
    if (plane.stalled) plane.pitch = lerp(plane.pitch, -13, 1 - Math.exp(-dt * 1.6)); // nose drops
  }
  plane.vspeed = plane.onGround ? 0 : vspeed;

  // --- integrate position -----------------------------------------------------
  const basis = attitudeBasis(plane.heading, plane.onGround ? 0 : plane.pitch * 0.92, 0);
  const prevY = plane.pos[1];
  plane.pos[0] += basis.fwd[0] * plane.speed * dt;
  plane.pos[2] += basis.fwd[2] * plane.speed * dt;
  plane.pos[1] += plane.vspeed * dt;
  if (plane.onGround) plane.groundRoll += plane.speed * dt;

  // Soft world edge: a gentle headwind wall far out over the sea.
  const range = Math.hypot(plane.pos[0], plane.pos[2]);
  if (range > 4600) {
    const push = (range - 4600) / range;
    plane.pos[0] -= plane.pos[0] * push;
    plane.pos[2] -= plane.pos[2] * push;
    events.push({ type: 'world-edge' });
  }
  plane.pos[1] = Math.min(plane.pos[1], 900); // service ceiling, such as it is

  // --- ground contact ---------------------------------------------------------
  const groundY = Math.max(0, terrainHeight(plane.pos[0], plane.pos[2]));
  const gearHeight = plane.gearDown ? 2.2 : 1.15;
  const bellyY = groundY + gearHeight;
  const overSea = terrainHeight(plane.pos[0], plane.pos[2]) < 0.4;
  if (!plane.onGround && plane.pos[1] <= bellyY) {
    const sinkRate = Math.max(0, -plane.vspeed);
    plane.pos[1] = bellyY;
    const bankTooMuch = Math.abs(plane.roll) > 27;
    const noseFirst = plane.pitch < -13;
    if (overSea) {
      plane.crashed = true;
      plane.crashReason = 'Ditched in the sea';
      events.push({ type: 'crash', reason: plane.crashReason });
    } else if (sinkRate > 7.5 || bankTooMuch || noseFirst) {
      plane.crashed = true;
      plane.crashReason = bankTooMuch ? 'Wingtip caught the ground'
        : noseFirst ? 'Nose-first arrival' : 'Came down far too hard';
      plane.hull = Math.max(0, plane.hull - 70);
      events.push({ type: 'crash', reason: plane.crashReason, sinkRate });
    } else {
      plane.onGround = true;
      plane.pitch = Math.max(plane.pitch, 0);
      plane.groundRoll = 0;
      const graded = gradeTouchdown(plane, sinkRate);
      plane.hull = Math.max(0, plane.hull - graded.damage);
      events.push({ type: 'touchdown', ...graded });
      if (plane.hull <= 0) {
        plane.crashed = true;
        plane.crashReason = 'The airframe gave up';
        events.push({ type: 'crash', reason: plane.crashReason });
      }
    }
  } else if (plane.onGround) {
    plane.pos[1] = bellyY;
    // Rolling into rising ground or a hillside at speed hurts.
    const slopeAhead = terrainHeight(
      plane.pos[0] + basis.fwd[0] * 16, plane.pos[2] + basis.fwd[2] * 16) - groundY;
    if (slopeAhead > 7 && plane.speed > 16 && !overRunway(plane, 30)) {
      plane.hull = Math.max(0, plane.hull - dt * 26);
      events.push({ type: 'scrape' });
      plane.speed = Math.max(0, plane.speed - dt * 14);
      if (plane.hull <= 0) {
        plane.crashed = true;
        plane.crashReason = 'Ran into the hillside';
        events.push({ type: 'crash', reason: plane.crashReason });
      }
    }
    // Lift-off: enough speed and a pull (or a bump of rising ground).
    if (plane.speed > PLANE.rotateSpeed && plane.pitch > 5.5) {
      plane.onGround = false;
      plane.vspeed = Math.sin(plane.pitch * DEG) * plane.speed * 0.7;
      events.push({ type: 'liftoff' });
    }
    void prevY;
  }
  return events;
}
