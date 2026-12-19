// EMBERLINE flight model: a small twin-seat fire-watch plane, "Ember".
// Bank turns her, lift fades into a stall, the lava river throws a thermal,
// the ash front shoves her around, and every landing is graded on sink,
// centreline, speed and alignment. Refits trade real numbers, not paint.

import { terrainHeight, lavaDistance, onRunway, RUNWAY } from './world.js';

export const REFITS = [
  { id: 'standard', name: 'Standard fit', note: 'Balanced tanks, hull and wing.',
    fuel: 100, hull: 100, thrust: 1.0, stall: 24, burn: 1.0, weight: 1.0 },
  { id: 'tanks', name: 'Long tanks', note: '+70% fuel, heavier: slower climb.',
    fuel: 170, hull: 100, thrust: 0.94, stall: 26, burn: 1.0, weight: 1.12 },
  { id: 'armour', name: 'Ash armour', note: 'Reinforced hull for storm work.',
    fuel: 92, hull: 165, thrust: 0.96, stall: 25, burn: 1.05, weight: 1.08 },
  { id: 'flaps', name: 'Slotted flaps', note: 'Stall 6 m/s slower, greaser landings.',
    fuel: 96, hull: 100, thrust: 0.98, stall: 18, burn: 1.0, weight: 1.0 },
  { id: 'turbo', name: 'Turbocharger', note: '+28% thrust, thirsty at full power.',
    fuel: 100, hull: 92, thrust: 1.28, stall: 25, burn: 1.45, weight: 1.02 },
];

export const FEATS = [
  ['first-ring', 'First Ember', 'Thread your first ring'],
  ['centreline', 'Dead Centre', 'Pass a ring within 6 m of centre'],
  ['streak', 'Ring Streak', 'Three rings without a miss'],
  ['thermal', 'Lava Rider', 'Climb 60 m in the lava thermal'],
  ['bullseye', 'Bullseye Pod', 'Coolant pod within 25 m of a pad'],
  ['storm', 'Storm Rider', 'Clear a gate inside the ash front'],
  ['knife', 'Knife-Edge', 'Hold 75° of bank for two seconds'],
  ['lowpass', 'Runway Buzz', 'Cross the strip under 30 m, fast'],
  ['greaser', 'Greaser', 'Land with an A grade'],
  ['nightowl', 'Night Owl', 'Finish any sortie after dark'],
];

export function newPlane(refit) {
  return {
    x: -1150, y: 330, z: RUNWAY.z, heading: Math.PI / 2, // east, down the strip
    pitch: 0.02, bank: 0, speed: 52, vy: 0, throttle: 0.62,
    fuel: refit.fuel, hull: refit.hull, gear: true, flaps: false,
    stalled: false, thermal: 0, gust: 0, grounded: false,
  };
}

export const headingDeg = (p) => ((p.heading * 180 / Math.PI) % 360 + 360) % 360;
export const forward = (p) => [Math.sin(p.heading), -Math.cos(p.heading)];
export const groundBelow = (p) => terrainHeight(p.x, p.z);
export const agl = (p) => p.y - groundBelow(p);

// One physics step. `input` is {pitch, bank, throttle} in -1..1 / steps,
// `env` carries the sortie's wind and storm strength. Returns events the
// caller turns into toasts, sounds and score: stall, touchdown, damage...
export function stepFlight(p, input, env, dt, refit, t) {
  const events = [];
  p.throttle = Math.max(0, Math.min(1, p.throttle + input.throttle * dt * 0.55));
  const authority = Math.max(0.25, Math.min(1, p.speed / 46));
  p.bank += (input.bank * 1.15 - p.bank) * Math.min(1, dt * 3.2) * authority;
  p.pitch += (input.pitch * 0.42 - p.pitch) * Math.min(1, dt * 2.4) * authority;

  // Coordinated turn from bank; a stalled wing barely turns at all.
  const stallSpeed = refit.stall * (p.flaps ? 0.82 : 1) * (1 + Math.abs(p.bank) * 0.35);
  p.stalled = p.speed < stallSpeed && !p.grounded;
  const turn = Math.tan(Math.max(-1.25, Math.min(1.25, p.bank))) * 9.81 / Math.max(18, p.speed);
  p.heading += turn * dt * (p.stalled ? 0.35 : 1);

  // Energy: thrust, drag, gravity along the flight path, gear/flap drag.
  const thrust = p.fuel > 0 ? p.throttle * 15.5 * refit.thrust : 0;
  const drag = 0.0038 * p.speed * p.speed + (p.gear ? 0.55 : 0) + (p.flaps ? 1.15 : 0);
  const gravity = Math.sin(p.pitch) * 9.81 / refit.weight;
  p.speed = Math.max(0, p.speed + (thrust - drag - gravity) * dt);
  if (p.fuel > 0) p.fuel = Math.max(0, p.fuel - p.throttle * refit.burn * dt * 0.55);

  // Vertical: pitch climbs, stall sinks, ground effect cushions the flare,
  // and the lava thermal is a free elevator with rough edges.
  let vy = Math.sin(p.pitch) * p.speed;
  if (p.stalled) vy -= (stallSpeed - p.speed) * 0.85 + 4;
  const height = agl(p);
  if (height < 14 && vy < 0) vy *= 0.55 + height / 32;
  const ld = lavaDistance(p.x, p.z);
  p.thermal = ld < 260 && height < 520 ? (1 - ld / 260) * 7.5 : 0;
  vy += p.thermal;
  // Ash-front gusts: smooth noise, stronger in the storm sortie.
  p.gust = env.storm * (Math.sin(t * 1.7 + p.x * 0.004) + Math.sin(t * 2.9 + p.z * 0.003)) * 2.6;
  vy += p.gust;
  p.vy = vy;

  const [fx, fz] = forward(p);
  const windX = env.wind[0], windZ = env.wind[1];
  p.x += (fx * p.speed * Math.cos(p.pitch) + windX) * dt;
  p.z += (fz * p.speed * Math.cos(p.pitch) + windZ) * dt;
  p.y += vy * dt;
  p.x = Math.max(-2600, Math.min(2600, p.x));
  p.z = Math.max(-2600, Math.min(2600, p.z));
  p.y = Math.min(1500, p.y);

  // Ground contact.
  const ground = groundBelow(p);
  const gearHeight = p.gear ? 3.2 : 1.4;
  if (p.y <= ground + gearHeight) {
    const sink = -vy;
    const onStrip = onRunway(p.x, p.z);
    if (p.grounded) {
      p.y = ground + gearHeight;
      p.speed = Math.max(0, p.speed - dt * (input.brake ? 14 : 3.5));
      if (p.throttle > 0.75 && p.speed > stallSpeed + 6) { p.grounded = false; events.push({ type: 'liftoff' }); }
    } else if (onStrip && p.gear && Math.abs(p.bank) < 0.35 && sink < 7.5) {
      p.y = ground + gearHeight; p.grounded = true;
      events.push({ type: 'touchdown', grade: gradeLanding(p, sink) });
    } else {
      const damage = 18 + sink * 9 + (p.gear ? 0 : 22) + Math.abs(p.bank) * 30;
      p.hull = Math.max(0, p.hull - damage);
      p.y = ground + gearHeight; p.grounded = true; p.speed *= 0.45;
      events.push({ type: 'hard-landing', damage: Math.round(damage), onStrip });
    }
  } else if (p.grounded && height > gearHeight + 2) {
    p.grounded = false;
  }
  if (p.hull <= 0) events.push({ type: 'wrecked' });
  if (p.fuel <= 0 && !p.grounded) events.push({ type: 'flameout' });
  return events;
}

// Landing grade from the four numbers a real checkride reads.
export function gradeLanding(p, sink) {
  const centre = Math.abs(p.z - RUNWAY.z);
  const speedErr = Math.abs(p.speed - 34);
  const align = Math.abs(Math.sin(p.heading - Math.PI / 2)) + Math.abs(Math.sin(p.heading + Math.PI / 2));
  let score = 100 - sink * 9 - centre * 1.5 - speedErr * 1.1 - Math.min(align, 1) * 26 - Math.abs(p.bank) * 30;
  score = Math.max(0, Math.round(score));
  const letter = score >= 88 ? 'A' : score >= 74 ? 'B' : score >= 58 ? 'C' : score >= 40 ? 'D' : 'F';
  return { score, letter, sink: Math.round(sink * 10) / 10, centre: Math.round(centre), speed: Math.round(p.speed) };
}
