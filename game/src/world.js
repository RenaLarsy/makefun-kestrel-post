// EMBERLINE world: one volcanic island at night, generated from formulas.
// A smoking cone, a glowing lava river running to the sea, ash-dark jungle,
// a lit village in the lava's path, and runway 09/27 on the south shore.
// Everything is deterministic: the same island every flight, no assets.

export const VOLCANO = { x: -720, z: -980, peak: 520 };
export const RUNWAY = { x0: -520, x1: 520, z: 980, y: 16, halfWidth: 26 };
export const VILLAGE = { x: 640, z: 560 };

// The lava river: a polyline from the crater lip down the south-east flank,
// past the village, into the sea. Distance to it drives both the emissive
// ground colour and the rising thermal the flight model reads.
export const LAVA_PATH = [
  [-700, -900], [-560, -700], [-380, -470], [-150, -240],
  [90, -40], [330, 170], [520, 380], [660, 620], [760, 880], [820, 1180],
];

export function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz || 1;
  let t = ((px - ax) * dx + (pz - az) * dz) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + dx * t, cz = az + dz * t;
  return Math.hypot(px - cx, pz - cz);
}

export function lavaDistance(x, z) {
  let best = 1e9;
  for (let i = 0; i < LAVA_PATH.length - 1; i++) {
    const a = LAVA_PATH[i], b = LAVA_PATH[i + 1];
    best = Math.min(best, distToSegment(x, z, a[0], a[1], b[0], b[1]));
  }
  return best;
}

function ridge(x, z) {
  return Math.sin(x * 0.0016 + z * 0.0009) * 46
    + Math.sin(x * -0.0007 + z * 0.0021 + 1.7) * 38
    + Math.sin((x + z) * 0.0042) * 12
    + Math.sin(x * 0.011 - z * 0.007) * 5;
}

// Analytic terrain height (metres). The runway bench is carved flat last so
// the strip, its lights and the touchdown grading all share one datum.
export function terrainHeight(x, z) {
  const r = Math.hypot(x, z + 100);
  const island = 165 * Math.exp(-((r / 1650) ** 2));
  const dv = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
  const cone = VOLCANO.peak * Math.exp(-((dv / 720) ** 2));
  const crater = -150 * Math.exp(-((dv / 210) ** 2));
  const falloff = Math.exp(-((r / 2100) ** 2));
  let h = island + cone + crater + ridge(x, z) * falloff - 26;
  // Flatten toward the lava channel so the river sits in a visible gully.
  const ld = lavaDistance(x, z);
  if (ld < 150) h -= (150 - ld) * 0.10;
  // Runway bench: smooth blend to strip height near the centreline.
  const rd = distToSegment(x, z, RUNWAY.x0 - 160, RUNWAY.z, RUNWAY.x1 + 160, RUNWAY.z);
  if (rd < 260) {
    const t = Math.max(0, Math.min(1, (260 - rd) / 190));
    const s = t * t * (3 - 2 * t);
    h = h * (1 - s) + RUNWAY.y * s;
  }
  return h;
}

export function onRunway(x, z) {
  return x >= RUNWAY.x0 && x <= RUNWAY.x1 && Math.abs(z - RUNWAY.z) <= RUNWAY.halfWidth;
}

// Ground colour at a point, before moonlight shading. `glow` is returned
// separately: lava and village windows emit, they are not lit.
export function groundColour(x, z, h, slope) {
  const ld = lavaDistance(x, z);
  const dv = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
  if (h < 2.5) return { rgb: [86, 74, 58], glow: 0 };            // wet ash sand
  if (ld < 23 && h > 4) {                                        // the river itself
    const core = Math.max(0, 1 - ld / 23);
    return { rgb: [120 + 135 * core, 26 + 74 * core * core, 8], glow: 0.55 + 0.45 * core };
  }
  if (ld < 50 && h > 4) return { rgb: [52, 30, 26], glow: 0.16 }; // cooling crust
  if (dv < 330) return { rgb: [96, 82, 52], glow: 0.05 };         // sulfur-stained cone
  if (slope > 0.85) return { rgb: [58, 56, 66], glow: 0 };        // basalt cliffs
  if (h > 330) return { rgb: [74, 70, 80], glow: 0 };             // bare ash highlands
  if (h > 150) return { rgb: [34, 52, 40], glow: 0 };             // dark pine belt
  const patch = Math.sin(x * 0.02) * Math.sin(z * 0.017) > 0.45;
  return { rgb: patch ? [30, 58, 34] : [24, 46, 32], glow: 0 };   // jungle / fields
}

// Coolant pads: painted circles the village crew marked beside the lava.
export const PADS = [
  { x: 430, z: 300, name: 'North firebreak' },
  { x: 610, z: 520, name: 'Village green' },
  { x: 740, z: 800, name: 'South shore' },
];

// Ember Rings: a loop that threads the crater rim, dives along the lava
// river and climbs back over the village. Each ring faces the next leg.
export const RINGS = [
  { x: -720, y: 760, z: -980 }, { x: -330, y: 640, z: -760 },
  { x: 60, y: 520, z: -430 }, { x: 330, y: 400, z: -60 },
  { x: 560, y: 300, z: 330 }, { x: 720, y: 240, z: 700 },
  { x: 260, y: 330, z: 1080 }, { x: -420, y: 560, z: 420 },
];

// Storm gates: higher, wider apart, inside the ash front north of the cone.
export const GATES = [
  { x: -1500, y: 620, z: -1500 }, { x: -700, y: 780, z: -1750 },
  { x: 150, y: 700, z: -1600 }, { x: 900, y: 580, z: -1150 },
  { x: 1300, y: 500, z: -350 }, { x: 700, y: 430, z: 250 },
];

// Village houses, hangars and the tower: simple lit boxes, placed once with
// a seeded scatter so the skyline never changes between flights.
export function buildings() {
  const out = [];
  let seed = 1234567;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < 46; i++) {
    const x = VILLAGE.x + (rnd() - 0.5) * 420;
    const z = VILLAGE.z + (rnd() - 0.5) * 340;
    if (lavaDistance(x, z) < 110) continue;
    out.push({ x, z, w: 14 + rnd() * 16, d: 12 + rnd() * 14, h: 8 + rnd() * 13, lit: 0.5 + rnd() * 0.5 });
  }
  out.push({ x: -180, z: RUNWAY.z + 95, w: 90, d: 46, h: 26, lit: 0.8 });   // hangar
  out.push({ x: 60, z: RUNWAY.z + 95, w: 90, d: 46, h: 26, lit: 0.7 });     // hangar
  out.push({ x: 300, z: RUNWAY.z + 110, w: 26, d: 26, h: 64, lit: 1 });     // tower
  return out;
}
