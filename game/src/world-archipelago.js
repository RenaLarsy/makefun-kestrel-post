// world-archipelago.js — the First Light islands: a deterministic heightfield
// of dawn islands, the home airfield (runway 09/27), the village, the
// lighthouse point, farms, thermals and the stranded boat. Pure data and
// height queries; drawing lives in renderer-dawn.js.

import { clamp, lerp, seeded, valueNoise, hash2 } from './math-camera.js';

// Island humps: centre, radius, peak height, and a name for the minimap and
// the sightseeing log. The home island is a long east-west ridge so runway
// 09 points straight into the sunrise.
export const ISLANDS = [
  { name: 'Kestrel Holm', x: 0, z: 0, r: 2100, peak: 150, elong: 1.55 },
  { name: 'Lighthouse Point', x: 3300, z: 1500, r: 1050, peak: 210, elong: 1.0 },
  { name: 'Pinefall Isle', x: -3200, z: 1900, r: 1250, peak: 330, elong: 1.1 },
  { name: 'South Farm Isle', x: 900, z: -3000, r: 1350, peak: 175, elong: 1.25 },
  { name: 'Gull Rock', x: 2900, z: -2100, r: 720, peak: 260, elong: 0.9 },
  { name: 'West Meadow', x: -3600, z: -1500, r: 1150, peak: 140, elong: 1.3 },
  { name: 'Snowcap', x: -700, z: 4300, r: 1500, peak: 620, elong: 1.0 },
  { name: 'Little Sister', x: 4600, z: 200, r: 640, peak: 120, elong: 1.0 },
];

export const RUNWAY = {
  // Centre, heading east (09). Length/width in metres, elevation of the pad.
  x: 0, z: 0, length: 980, width: 64, elevation: 26, heading: Math.PI / 2,
};

export const VILLAGE = { x: -1050, z: 620, name: 'Dawnwick' };
export const LIGHTHOUSE = { x: 3300, z: 1500, towerHeight: 88 };
export const BOAT = { x: 5600, z: 900, name: 'MV Petrel' };
export const HANGAR = { x: -260, z: -150 };
export const TOWER = { x: 190, z: -145 };

// Rising air over sunlit east slopes. Flying through one is free altitude
// if the pilot is patient — and a trap for the mail-drop aim if they forget.
export const THERMALS = [
  { x: 1500, z: 900, r: 420, lift: 3.4, label: 'east slope' },
  { x: -2400, z: 2300, r: 480, lift: 4.1, label: 'Pinefall shoulder' },
  { x: 1500, z: -2600, r: 440, lift: 3.0, label: 'farm fields' },
  { x: 3300, z: 2100, r: 400, lift: 3.8, label: 'lighthouse cliff' },
];

// Sightseeing landmarks for Free Flight and the minimap labels.
export const LANDMARKS = [
  { name: 'Dawnwick village', x: VILLAGE.x, z: VILLAGE.z, r: 520 },
  { name: 'the lighthouse', x: LIGHTHOUSE.x, z: LIGHTHOUSE.z, r: 560 },
  { name: 'Snowcap summit', x: -700, z: 4300, r: 700 },
  { name: 'Gull Rock arch', x: 2900, z: -2100, r: 520 },
  { name: 'South Farm', x: 900, z: -3000, r: 600 },
  { name: 'Pinefall falls', x: -3200, z: 1900, r: 620 },
];

// Raw island height before the airfield pad is flattened into it.
function islandHeight(x, z) {
  let h = -26; // seabed
  for (const isle of ISLANDS) {
    const dx = (x - isle.x) / isle.elong;
    const dz = z - isle.z;
    const d = Math.sqrt(dx * dx + dz * dz) / isle.r;
    if (d > 1.6) continue;
    // Smooth dome with a flattened top, roughened by two noise octaves.
    const dome = Math.max(0, 1 - d * d);
    const shaped = Math.pow(dome, 1.35);
    const rough = 0.72
      + 0.42 * valueNoise(x / 620 + isle.x * 0.001, z / 620)
      + 0.20 * valueNoise(x / 190, z / 190 + isle.z * 0.001);
    h = Math.max(h, -18 + isle.peak * shaped * rough);
  }
  return h;
}

// Distance from the runway centreline segment, for pad flattening and for
// deciding whether a touchdown is on the strip, the grass, or the sea.
export function runwayFrame(x, z) {
  const along = x - RUNWAY.x;          // runway runs east-west
  const across = z - RUNWAY.z;
  return {
    along,
    across,
    onStrip: Math.abs(along) <= RUNWAY.length / 2 && Math.abs(across) <= RUNWAY.width / 2,
    onPad: Math.abs(along) <= RUNWAY.length / 2 + 130 && Math.abs(across) <= 170,
  };
}

// Terrain height everywhere. The airfield pad and the village green are
// levelled so landings and mail pads sit on honest flat ground.
export function terrainHeight(x, z) {
  let h = islandHeight(x, z);
  const frame = runwayFrame(x, z);
  if (frame.onPad) {
    const edge = Math.max(
      Math.abs(frame.along) / (RUNWAY.length / 2 + 130),
      Math.abs(frame.across) / 170,
    );
    const t = clamp((edge - 0.72) / 0.28, 0, 1);
    h = lerp(RUNWAY.elevation, h, t * t);
  }
  // Approach corridor west of the threshold and departure climb east:
  // terrain is capped under a shallow clearing slope so final approach
  // over the island ridge stays visible and flyable.
  if (Math.abs(z) < 300) {
    const side = clamp((300 - Math.abs(z)) / 140, 0, 1);
    if (x < -RUNWAY.length / 2 && x > -2900) {
      const cap = RUNWAY.elevation + (-RUNWAY.length / 2 - x) * 0.045;
      if (h > cap) h = lerp(h, cap, side);
    } else if (x > RUNWAY.length / 2 && x < 2900) {
      const cap = RUNWAY.elevation + (x - RUNWAY.length / 2) * 0.06;
      if (h > cap) h = lerp(h, cap, side);
    }
  }
  // Village green terrace.
  const vd = Math.hypot(x - VILLAGE.x, z - VILLAGE.z);
  if (vd < 430) {
    const t = clamp((vd - 250) / 180, 0, 1);
    h = lerp(34, h, t * t);
  }
  // South farm terrace for the third mail pad.
  const fd = Math.hypot(x - 900, z + 2900);
  if (fd < 460) {
    const t = clamp((fd - 270) / 190, 0, 1);
    h = lerp(30, h, t * t);
  }
  return h;
}

// Colour of a terrain point by height, slope and patchwork noise. Bright
// dawn palette: pale sand, spring green, pine dark, warm rock, snow.
export function terrainColour(x, z, h, slope) {
  const patch = valueNoise(x / 340, z / 340);
  const field = hash2(Math.floor(x / 260), Math.floor(z / 260));
  let c;
  if (h < 1.5) c = [238, 214, 160];                       // wet sand rim
  else if (h < 7) c = [246, 226, 170];                    // dry beach
  else if (h > 430) c = [250, 252, 255];                  // snowcap
  else if (h > 330) c = [196, 178, 168];                  // high rock
  else if (slope > 0.55) c = [168, 132, 104];             // cliff face
  else if (field > 0.78 && h < 90) c = [240, 205, 110];   // wheat field
  else if (field > 0.64 && h < 90) c = [150, 196, 96];    // pasture
  else if (patch > 0.62) c = [74, 148, 82];               // pine forest floor
  else c = [106, 184, 96];                                // meadow green
  // Sun-facing warmth: east slopes catch first light.
  const warm = clamp(0.5 + (valueNoise(x / 900 + 9, z / 900) - 0.5), 0, 1);
  return [
    Math.min(255, Math.round(c[0] * (0.92 + warm * 0.16))),
    Math.min(255, Math.round(c[1] * (0.94 + warm * 0.10))),
    Math.round(c[2] * 0.96),
  ];
}

// --- Scenery placement (deterministic, built once) -----------------------

function scatter(count, seed, accept) {
  const rand = seeded(seed);
  const out = [];
  let guard = count * 30;
  while (out.length < count && guard-- > 0) {
    const x = (rand() * 2 - 1) * 6200;
    const z = (rand() * 2 - 1) * 5600;
    const h = terrainHeight(x, z);
    if (accept(x, z, h)) out.push({ x, z, h, r: rand() });
  }
  return out;
}

// Pine trees on green slopes, never on the strip or the village green.
export const TREES = scatter(520, 7101, (x, z, h) => {
  if (h < 9 || h > 330) return false;
  if (runwayFrame(x, z).onPad) return false;
  if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 300) return false;
  return valueNoise(x / 340, z / 340) > 0.52;
});

// Village houses ringed around the green, windows lit for dawn.
export const HOUSES = (() => {
  const rand = seeded(4242);
  const houses = [];
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * Math.PI * 2 + rand() * 0.16;
    const rad = 150 + rand() * 190;
    const x = VILLAGE.x + Math.cos(a) * rad * 1.25;
    const z = VILLAGE.z + Math.sin(a) * rad;
    houses.push({
      x, z, h: terrainHeight(x, z),
      w: 26 + rand() * 22, d: 22 + rand() * 18, tall: 16 + rand() * 14,
      rot: rand() * Math.PI,
      wall: [[252, 240, 214], [250, 226, 196], [238, 244, 250], [252, 232, 222]][i % 4],
      roof: [[196, 84, 64], [150, 70, 58], [96, 110, 140], [178, 96, 66]][i % 4],
    });
  }
  return houses;
})();

// Farm barns and hay bales on South Farm Isle.
export const BARNS = (() => {
  const rand = seeded(909);
  const barns = [];
  for (let i = 0; i < 7; i++) {
    const x = 620 + rand() * 620;
    const z = -3150 + rand() * 520;
    barns.push({ x, z, h: terrainHeight(x, z), w: 44, d: 30, tall: 22, rot: rand() * 0.8 });
  }
  return barns;
})();

// Dawn clouds: flat-bottomed puffs drifting slowly east, well above the
// mail run so they decorate rather than hide the route.
export const CLOUDS = (() => {
  const rand = seeded(1313);
  const clouds = [];
  for (let i = 0; i < 42; i++) {
    clouds.push({
      x: (rand() * 2 - 1) * 9000,
      y: 950 + rand() * 750,
      z: (rand() * 2 - 1) * 9000,
      r: 380 + rand() * 620,
      puffs: 4 + Math.floor(rand() * 4),
      seed: rand() * 100,
    });
  }
  return clouds;
})();

// Gulls wheeling over the harbour side of Lighthouse Point.
export const GULLS = (() => {
  const rand = seeded(777);
  const gulls = [];
  for (let i = 0; i < 16; i++) {
    gulls.push({
      cx: 2900 + rand() * 900, cz: 1100 + rand() * 900,
      cy: 190 + rand() * 160, rad: 90 + rand() * 220,
      speed: 0.14 + rand() * 0.16, phase: rand() * Math.PI * 2,
    });
  }
  return gulls;
})();

// Thermal lift at a point, 0 outside every column.
export function thermalLift(x, y, z) {
  let lift = 0;
  for (const t of THERMALS) {
    const d = Math.hypot(x - t.x, z - t.z);
    if (d < t.r && y < 1250) {
      lift = Math.max(lift, t.lift * (1 - (d / t.r) * 0.55));
    }
  }
  return lift;
}

// The dawn westerly: a steady breeze with slow gusts, read by the windsock,
// felt by the crates, and shown on the HUD so drops can be aimed upwind.
export function windAt(time) {
  const gust = Math.sin(time * 0.23) * 1.6 + Math.sin(time * 0.71 + 1.7) * 0.9;
  return {
    // Blowing FROM the west (270 deg) toward the east, a touch northerly.
    fromDeg: 262 + Math.sin(time * 0.11) * 14,
    speed: 6.5 + gust,           // m/s
    x: 6.2 + gust * 0.9,         // eastward push
    z: 1.1 + Math.sin(time * 0.31) * 0.7,
    gust,
  };
}
