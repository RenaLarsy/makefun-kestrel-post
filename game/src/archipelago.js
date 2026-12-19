// archipelago.js — the world of Kestrel Post: a dawn archipelago of heightfield
// islands, the home airfield, the mail village, lighthouse, farm, trees, clouds
// and the stranded boat. Everything here is static geometry built once at load;
// the renderer only projects and paints it. terrainHeight() is the single source
// of truth shared by the mesh, the flight model and object placement.

import { clamp, lerp, smoothstep, makeRng, rgb, shadeColor, mixColor, vNorm, vCross, vSub } from './math3d.js';

// Sun low in the east, just after dawn. Direction TO the sun, for shading.
export const SUN_DIR = vNorm([0.96, 0.17, 0.2]);
export const FOG_COLOR = rgb('#f2b98a'); // peach dawn haze distant things melt into
export const SEA_LEVEL = 0;

export const RUNWAY = {
  x1: -450, x2: 450, z: 700, y: 18, width: 38, heading: 90, // runway 09/27, east-west
  thresholdX: -450, // landing threshold for runway 09 (approach from the west)
};
export const VILLAGE = { x: 1450, z: -330, y: 13 };
export const LIGHTHOUSE = { x: -1880, z: 40 };
export const BOAT = { x: 2380, z: 1080, heading: 35 };
export const MAIL_PADS = [
  { id: 'village', name: 'Village green', x: 1450, z: -330, r: 30 },
  { id: 'lighthouse', name: 'Lighthouse point', x: -1760, z: 150, r: 28 },
  { id: 'farm', name: 'South farm', x: 750, z: 1980, r: 30 },
];

// Island blobs: centre, radius, peak height. The big north-west one carries the
// snow-capped peak; the rest are green mail stops and scenery.
export const ISLANDS = [
  { x: -150, z: 750, r: 980, h: 52 },    // home island + airfield
  { x: 1550, z: -550, r: 820, h: 62 },   // village island
  { x: -1550, z: -1650, r: 1080, h: 355 }, // snow peak
  { x: 750, z: 2080, r: 760, h: 54 },    // south farm island
  { x: -1980, z: 180, r: 520, h: 66 },   // lighthouse islet
  { x: 620, z: -1520, r: 400, h: 34 },
  { x: 2520, z: 260, r: 540, h: 76 },
  { x: -720, z: -620, r: 440, h: 30 },
  { x: 1950, z: 1580, r: 620, h: 48 },
  { x: -2600, z: -900, r: 700, h: 90 },
  { x: 300, z: -2600, r: 800, h: 110 },
];

// --- deterministic value noise ---------------------------------------------
function hash2(ix, iz) {
  let n = (ix * 374761393 + iz * 668265263) | 0;
  n = Math.imul(n ^ (n >> 13), 1274126177);
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}
function valueNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  return lerp(
    lerp(hash2(ix, iz), hash2(ix + 1, iz), sx),
    lerp(hash2(ix, iz + 1), hash2(ix + 1, iz + 1), sx),
    sz,
  );
}
const fbm = (x, z) =>
  valueNoise(x, z) * 0.55 + valueNoise(x * 2.13 + 7, z * 2.13 + 3) * 0.3 +
  valueNoise(x * 4.7 + 13, z * 4.7 + 9) * 0.15;

// --- terrain height ----------------------------------------------------------
function flattenToward(h, x, z, cx, cz, radius, target, feather) {
  const d = Math.hypot(x - cx, z - cz);
  const t = smoothstep(radius + feather, radius - feather, d);
  return lerp(h, target, t);
}

export function terrainHeight(x, z) {
  let h = -16 + fbm(x * 0.0009 + 40, z * 0.0009) * 7; // seabed
  for (const isl of ISLANDS) {
    const d = Math.hypot(x - isl.x, z - isl.z) / isl.r;
    if (d >= 1.25) continue;
    const profile = Math.pow(Math.max(0, 1 - d * d), 1.3);
    const ridge = 0.72 + fbm(x * 0.0016 + isl.x * 0.01, z * 0.0016) * 0.62;
    h += isl.h * profile * ridge + isl.h * 0.16 * Math.max(0, 1 - d);
  }
  // Airfield plateau: a flat shelf the runway sits on.
  const rx = clamp(Math.abs(x) - 560, 0, 400);
  const rz = clamp(Math.abs(z - RUNWAY.z) - 95, 0, 400);
  const rd = Math.hypot(rx, rz);
  h = lerp(h, RUNWAY.y, smoothstep(240, 30, rd));
  // Village green, farm pad and lighthouse point are levelled for mail work.
  h = flattenToward(h, x, z, VILLAGE.x, VILLAGE.z, 250, VILLAGE.y, 190);
  h = flattenToward(h, x, z, 750, 1980, 150, 17, 150);
  h = flattenToward(h, x, z, LIGHTHOUSE.x, LIGHTHOUSE.z, 90, 30, 130);
  return h;
}

// --- static geometry primitives ----------------------------------------------
// A polygon is { pts: [[x,y,z]...], col: [r,g,b], alpha?, glow? } with the dawn
// sun shading already baked into col. The renderer adds fog by depth.
export function shadeBySun(col, pts) {
  if (pts.length < 3) return col;
  const n = vNorm(vCross(vSub(pts[1], pts[0]), vSub(pts[2], pts[0])));
  const facing = Math.abs(n[0] * SUN_DIR[0] + n[1] * SUN_DIR[1] + n[2] * SUN_DIR[2]);
  const up = Math.abs(n[1]);
  return shadeColor(col, 0.58 + facing * 0.5 + up * 0.14);
}
const poly = (pts, col, extra = {}) => ({ pts, col: shadeBySun(col, pts), ...extra });
// Markings paint after the ground they lie on (negative depth bias), or the
// painter's sort would let nearer-centroid terrain quads swallow them.
const flatPoly = (pts, col, extra = {}) => ({ pts, col, depthBias: -25, ...extra });

// Axis-aligned (optionally yawed) box with per-face colours.
export function buildBox(cx, cy, cz, w, h, d, yawDeg, wallCol, roofCol) {
  const a = (yawDeg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const corner = (lx, ly, lz) => [cx + lx * c - lz * s, cy + ly, cz + lx * s + lz * c];
  const x = w / 2, z = d / 2;
  const b = [corner(-x, 0, -z), corner(x, 0, -z), corner(x, 0, z), corner(-x, 0, z)];
  const t = [corner(-x, h, -z), corner(x, h, -z), corner(x, h, z), corner(-x, h, z)];
  const out = [poly([t[0], t[1], t[2], t[3]], roofCol)];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    out.push(poly([b[i], b[j], t[j], t[i]], wallCol));
  }
  return out;
}

// Pitched roof prism sitting on a box footprint.
export function buildRoof(cx, cy, cz, w, h, d, yawDeg, col) {
  const a = (yawDeg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const corner = (lx, ly, lz) => [cx + lx * c - lz * s, cy + ly, cz + lx * s + lz * c];
  const x = w / 2, z = d / 2;
  const e = [corner(-x, 0, -z), corner(x, 0, -z), corner(x, 0, z), corner(-x, 0, z)];
  const r1 = corner(-x, h, 0), r2 = corner(x, h, 0);
  return [
    poly([e[0], e[1], r2, r1], col),
    poly([e[2], e[3], r1, r2], col),
    poly([e[1], e[2], r2], col),
    poly([e[3], e[0], r1], col),
  ];
}

// Cone (pine tree, windsock, lighthouse cap) with a few flat facets.
export function buildCone(cx, cy, cz, radius, height, sides, col) {
  const out = [];
  const apex = [cx, cy + height, cz];
  for (let i = 0; i < sides; i++) {
    const a1 = (i / sides) * Math.PI * 2, a2 = ((i + 1) / sides) * Math.PI * 2;
    out.push(poly([
      [cx + Math.cos(a1) * radius, cy, cz + Math.sin(a1) * radius],
      [cx + Math.cos(a2) * radius, cy, cz + Math.sin(a2) * radius],
      apex,
    ], col));
  }
  return out;
}

// Tapered cylinder in stacked bands (lighthouse stripes).
export function buildBandedTower(cx, cy, cz, rBottom, rTop, height, bands, cols) {
  const out = [], sides = 10;
  for (let b = 0; b < bands; b++) {
    const y0 = cy + (height * b) / bands, y1 = cy + (height * (b + 1)) / bands;
    const r0 = lerp(rBottom, rTop, b / bands), r1 = lerp(rBottom, rTop, (b + 1) / bands);
    for (let i = 0; i < sides; i++) {
      const a1 = (i / sides) * Math.PI * 2, a2 = ((i + 1) / sides) * Math.PI * 2;
      out.push(poly([
        [cx + Math.cos(a1) * r0, y0, cz + Math.sin(a1) * r0],
        [cx + Math.cos(a2) * r0, y0, cz + Math.sin(a2) * r0],
        [cx + Math.cos(a2) * r1, y1, cz + Math.sin(a2) * r1],
        [cx + Math.cos(a1) * r1, y1, cz + Math.sin(a1) * r1],
      ], cols[b % cols.length]));
    }
  }
  return out;
}

// --- terrain mesh --------------------------------------------------------------
const TERRAIN_COLORS = {
  deep: rgb('#175263'), shallow: rgb('#2e7d86'), sand: rgb('#e9cd93'),
  grass: rgb('#5f9c4c'), dryGrass: rgb('#84a856'), forest: rgb('#2f6b3c'),
  rock: rgb('#8d7d72'), snow: rgb('#f5f8fb'),
};
function terrainColor(h, slope, moisture) {
  let c;
  if (h < -2.5) c = mixColor(TERRAIN_COLORS.deep, TERRAIN_COLORS.shallow, smoothstep(-14, -2.5, h));
  else if (h < 0.6) c = mixColor(TERRAIN_COLORS.shallow, TERRAIN_COLORS.sand, smoothstep(-2.5, 0.4, h));
  else if (h < 3.2) c = TERRAIN_COLORS.sand;
  else {
    c = mixColor(TERRAIN_COLORS.grass, TERRAIN_COLORS.dryGrass, moisture);
    c = mixColor(c, TERRAIN_COLORS.forest, smoothstep(28, 80, h) * 0.55);
  }
  c = mixColor(c, TERRAIN_COLORS.rock, smoothstep(0.55, 1.05, slope));
  if (h > 175) c = mixColor(c, TERRAIN_COLORS.snow, smoothstep(175, 235, h) * (1 - smoothstep(0.9, 1.5, slope)));
  return c;
}

export function buildTerrainMesh() {
  const EXTENT = 4400, CELLS = 124, step = (EXTENT * 2) / CELLS;
  const heights = [];
  for (let j = 0; j <= CELLS; j++) {
    heights.push([]);
    for (let i = 0; i <= CELLS; i++) {
      heights[j].push(terrainHeight(-EXTENT + i * step, -EXTENT + j * step));
    }
  }
  const quads = [];
  for (let j = 0; j < CELLS; j++) {
    for (let i = 0; i < CELLS; i++) {
      const x = -EXTENT + i * step, z = -EXTENT + j * step;
      const h00 = heights[j][i], h10 = heights[j][i + 1];
      const h01 = heights[j + 1][i], h11 = heights[j + 1][i + 1];
      const hAvg = (h00 + h10 + h01 + h11) / 4;
      if (hAvg < -9) continue; // deep seabed: the sea grid covers it
      const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / step;
      const moisture = fbm(x * 0.00042 + 21, z * 0.00042);
      const pts = [
        [x, h00, z], [x + step, h10, z], [x + step, h11, z + step], [x, h01, z + step],
      ];
      quads.push({
        pts,
        col: shadeBySun(terrainColor(hAvg, slope, moisture), pts),
        cx: x + step / 2, cy: hAvg, cz: z + step / 2,
      });
    }
  }
  return quads;
}

// Sea as a coarse grid of quads so it painter-sorts against the islands.
// Cells toward the sun carry a warm glitter tint.
export function buildSeaGrid() {
  const EXTENT = 7000, CELLS = 46, step = (EXTENT * 2) / CELLS;
  const deep = rgb('#1e5f70'), lit = rgb('#357f8c'), glitter = rgb('#c98a4e');
  const quads = [];
  for (let j = 0; j < CELLS; j++) {
    for (let i = 0; i < CELLS; i++) {
      const x = -EXTENT + i * step, z = -EXTENT + j * step;
      const cx = x + step / 2, cz = z + step / 2;
      const sunward = clamp((cx * SUN_DIR[0] + cz * SUN_DIR[2]) / 4200, -1, 1);
      let col = mixColor(deep, lit, 0.4 + sunward * 0.2 + hash2(i, j) * 0.04);
      // Glitter path: a bright lane on the water under the sun, east of origin.
      const lane = Math.exp(-Math.pow((cz - cx * 0.21) / 920, 2)) * smoothstep(-400, 1600, cx);
      col = mixColor(col, glitter, lane * (0.1 + hash2(i * 3, j * 7) * 0.2));
      quads.push({
        pts: [[x, 0, z], [x + step, 0, z], [x + step, 0, z + step], [x, 0, z + step]],
        // Sea cells are huge; without a depth bias their near centroids paint
        // over islands behind them. Bias them far: land always wins, and the
        // underwater terrain is coloured as shallows anyway.
        col, cx, cy: 0, cz, depthBias: 560,
      });
    }
  }
  return quads;
}

// Sparkle points scattered on the glitter lane; the renderer twinkles them.
export function buildGlitterPoints() {
  const rng = makeRng(4242), pts = [];
  for (let i = 0; i < 700; i++) {
    const x = -600 + rng() * 5200;
    const z = x * 0.21 + (rng() + rng() - 1) * 750;
    pts.push({ x, z, phase: rng() * Math.PI * 2 });
  }
  return pts;
}

// --- airfield ------------------------------------------------------------------
export function buildAirfield() {
  const polys = [], labels = [];
  const { x1, x2, z, y, width } = RUNWAY, hw = width / 2, top = y + 0.18;
  const asphalt = rgb('#3c4148'), paint = rgb('#f4f1e6'), yellow = rgb('#f2c14e');
  polys.push(flatPoly([[x1 - 30, top, z - hw], [x2 + 30, top, z - hw], [x2 + 30, top, z + hw], [x1 - 30, top, z + hw]], asphalt));
  // Edge lines.
  for (const s of [-1, 1]) {
    polys.push(flatPoly([[x1 - 30, top + 0.03, z + s * (hw - 1.2)], [x2 + 30, top + 0.03, z + s * (hw - 1.2)],
      [x2 + 30, top + 0.03, z + s * (hw - 2.4)], [x1 - 30, top + 0.03, z + s * (hw - 2.4)]], paint));
  }
  // Threshold piano keys at both ends.
  for (const endX of [x1, x2]) {
    const dir = endX === x1 ? 1 : -1;
    for (let k = 0; k < 6; k++) {
      const kz = z - hw + 4 + k * 6;
      polys.push(flatPoly([
        [endX + dir * 6, top + 0.04, kz], [endX + dir * 34, top + 0.04, kz],
        [endX + dir * 34, top + 0.04, kz + 3.4], [endX + dir * 6, top + 0.04, kz + 3.4],
      ], paint));
    }
    // Touchdown zone bars.
    for (const off of [95, 150]) {
      for (const s of [-1, 1]) {
        polys.push(flatPoly([
          [endX + dir * off, top + 0.04, z + s * 7], [endX + dir * (off + 22), top + 0.04, z + s * 7],
          [endX + dir * (off + 22), top + 0.04, z + s * 10.5], [endX + dir * off, top + 0.04, z + s * 10.5],
        ], paint));
      }
    }
  }
  // Centreline dashes.
  for (let x = x1 + 60; x < x2 - 50; x += 62) {
    polys.push(flatPoly([[x, top + 0.04, z - 0.9], [x + 34, top + 0.04, z - 0.9],
      [x + 34, top + 0.04, z + 0.9], [x, top + 0.04, z + 0.9]], paint));
  }
  labels.push({ pos: [x1 + 78, top + 0.1, z], text: '09', size: 30, rot: 90 });
  labels.push({ pos: [x2 - 78, top + 0.1, z], text: '27', size: 30, rot: -90 });
  // Apron, hangar, tower and fuel drums south of the strip.
  polys.push(flatPoly([[-190, y + 0.1, z + 55], [150, y + 0.1, z + 55], [150, y + 0.1, z + 150], [-190, y + 0.1, z + 150]], rgb('#565b61')));
  polys.push(flatPoly([[-40, y + 0.12, z + hw], [30, y + 0.12, z + hw], [30, y + 0.12, z + 58], [-40, y + 0.12, z + 58]], rgb('#4a4f55')));
  const hangarY = terrainHeight(-120, z + 112);
  polys.push(...buildBox(-120, hangarY, z + 112, 64, 17, 42, 0, rgb('#7a4a38'), rgb('#5d3a2c')));
  polys.push(...buildRoof(-120, hangarY + 17, z + 112, 68, 10, 46, 0, rgb('#8c4a34')));
  labels.push({ pos: [-120, hangarY + 13, z + 88], text: 'KESTREL POST', size: 9, rot: 0, upright: true });
  const towerY = terrainHeight(95, z + 105);
  polys.push(...buildBox(95, towerY, z + 105, 12, 30, 12, 0, rgb('#e6dcc4'), rgb('#b8452f')));
  polys.push(...buildBox(95, towerY + 30, z + 105, 16, 7, 16, 0, rgb('#2c4a5e'), rgb('#3a3f45')));
  const rng = makeRng(99);
  for (let i = 0; i < 7; i++) {
    const dx = 30 + rng() * 46, dz = z + 78 + rng() * 26;
    polys.push(...buildBox(dx, terrainHeight(dx, dz), dz, 2.4, 3.4, 2.4, rng() * 40,
      i % 2 ? rgb('#c8402e') : rgb('#2e7d86'), rgb('#333a40')));
  }
  // Mail sacks and crates waiting on the apron.
  for (let i = 0; i < 6; i++) {
    const dx = -30 + rng() * 60, dz = z + 66 + rng() * 18;
    polys.push(...buildBox(dx, terrainHeight(dx, dz), dz, 3.6, 2.6, 3.6, rng() * 90,
      rgb('#a9805a'), rgb('#8a6a48')));
  }
  // Runway edge lights (glowing dots the renderer draws after the polys).
  const edgeLights = [];
  for (let x = x1 - 20; x <= x2 + 20; x += 78) {
    edgeLights.push([x, top + 0.8, z - hw - 2.5], [x, top + 0.8, z + hw + 2.5]);
  }
  // PAPI lights beside the 09 threshold: red/white by glide angle (renderer).
  const papi = [0, 1, 2, 3].map((i) => [x1 + 14, top + 1, z - hw - 9 - i * 5]);
  // Windsock north of the strip.
  const sockBase = [150, terrainHeight(150, z - 62), z - 62];
  polys.push(...buildBox(sockBase[0], sockBase[1], sockBase[2], 0.8, 13, 0.8, 0, rgb('#d8d3c4'), rgb('#d8d3c4')));
  const sock = { base: sockBase, top: [sockBase[0], sockBase[1] + 13, sockBase[2]] };
  return { polys, labels, edgeLights, papi, sock };
}

// --- village, farm, lighthouse -------------------------------------------------
const HOUSE_WALLS = ['#f2e3c2', '#e8b4a0', '#cfe0d8', '#f4d48a', '#e6dcc4', '#d9a05b'].map(rgb);
const HOUSE_ROOFS = ['#b8452f', '#8c4a34', '#5d6e7a', '#a03d2a'].map(rgb);

function buildHouse(rng, x, z, yaw) {
  const y = terrainHeight(x, z) - 0.4;
  const w = 13 + rng() * 9, d = 11 + rng() * 7, h = 7 + rng() * 4;
  const wall = HOUSE_WALLS[(rng() * HOUSE_WALLS.length) | 0];
  const roof = HOUSE_ROOFS[(rng() * HOUSE_ROOFS.length) | 0];
  const polys = [
    ...buildBox(x, y, z, w, h, d, yaw, wall, roof),
    ...buildRoof(x, y + h, z, w + 1.6, 4.5 + rng() * 2, d + 1.6, yaw, roof),
  ];
  // Lit windows: warm quads slightly proud of the south wall, dawn households awake.
  const a = (yaw * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const win = rgb('#ffd98a');
  for (let i = 0; i < 3; i++) {
    const lx = -w / 3 + i * (w / 3), lz = d / 2 + 0.09;
    const px = x + lx * c - lz * s, pz = z + lx * s + lz * c;
    const qx = px + 1.1 * c, qz = pz + 1.1 * s;
    polys.push(flatPoly([[px - 1.1 * c, y + 2.6, pz - 1.1 * s], [qx, y + 2.6, qz],
      [qx, y + 5.2, qz], [px - 1.1 * c, y + 5.2, pz - 1.1 * s]], win, { glow: 0.8 }));
  }
  return polys;
}

export function buildSettlements() {
  const rng = makeRng(20261219);
  const polys = [];
  // Village: two lanes of houses around the green, a church with a spire.
  for (let i = 0; i < 26; i++) {
    const ang = (i / 26) * Math.PI * 2 + rng() * 0.2;
    const rad = 95 + (i % 3) * 62 + rng() * 34;
    const x = VILLAGE.x + Math.cos(ang) * rad;
    const z = VILLAGE.z + Math.sin(ang) * rad * 0.82;
    if (terrainHeight(x, z) < 3) continue;
    polys.push(...buildHouse(rng, x, z, rng() * 70 - 35));
  }
  const churchY = terrainHeight(VILLAGE.x + 120, VILLAGE.z - 95);
  polys.push(...buildBox(VILLAGE.x + 120, churchY, VILLAGE.z - 95, 18, 13, 30, 12, rgb('#f4efe2'), rgb('#5d6e7a')));
  polys.push(...buildRoof(VILLAGE.x + 120, churchY + 13, VILLAGE.z - 95, 20, 8, 32, 12, rgb('#5d6e7a')));
  polys.push(...buildBox(VILLAGE.x + 108, churchY, VILLAGE.z - 112, 9, 30, 9, 12, rgb('#f4efe2'), rgb('#5d6e7a')));
  polys.push(...buildCone(VILLAGE.x + 108, churchY + 30, VILLAGE.z - 112, 6.5, 15, 6, rgb('#42525e')));
  // Farm buildings by the south pad.
  for (let i = 0; i < 5; i++) {
    const x = 660 + rng() * 190, z = 1870 + rng() * 130;
    polys.push(...buildHouse(rng, x, z, rng() * 60 - 30));
  }
  polys.push(...buildBox(845, terrainHeight(845, 1905), 1905, 30, 12, 18, 20, rgb('#a03d2a'), rgb('#7a2f20')));
  polys.push(...buildRoof(845, terrainHeight(845, 1905) + 12, 1905, 32, 7, 20, 20, rgb('#7a2f20')));
  // A few cottages near the home airfield and on the east island.
  for (const [x, z] of [[-330, 905], [-255, 945], [330, 920], [2480, 330], [2580, 200], [620, -1460]]) {
    if (terrainHeight(x, z) > 3) polys.push(...buildHouse(rng, x, z, rng() * 80 - 40));
  }
  // Lighthouse: red/white bands, gallery, lamp room, keeper's cottage.
  const ly = terrainHeight(LIGHTHOUSE.x, LIGHTHOUSE.z);
  polys.push(...buildBandedTower(LIGHTHOUSE.x, ly, LIGHTHOUSE.z, 7.5, 5, 44, 5,
    [rgb('#f4efe2'), rgb('#c8402e')]));
  polys.push(...buildBox(LIGHTHOUSE.x, ly + 44, LIGHTHOUSE.z, 11, 2.4, 11, 0, rgb('#333a40'), rgb('#333a40')));
  polys.push(...buildBox(LIGHTHOUSE.x, ly + 46.4, LIGHTHOUSE.z, 7, 6, 7, 0, rgb('#ffd98a'), rgb('#333a40')));
  polys.push(...buildCone(LIGHTHOUSE.x, ly + 52.4, LIGHTHOUSE.z, 6, 6, 8, rgb('#b8452f')));
  polys.push(...buildHouse(rng, LIGHTHOUSE.x + 42, LIGHTHOUSE.z + 34, 24));
  // Dirt lanes through the village and crop fields around village and farm,
  // so the ground reads as worked land, not a billiard table.
  const dirt = rgb('#b99a6b');
  const lane = (x1, z1, x2, z2, w) => {
    const steps = 14;
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps, t1 = (i + 1) / steps;
      const ax = lerp(x1, x2, t0), az = lerp(z1, z2, t0);
      const bx = lerp(x1, x2, t1), bz = lerp(z1, z2, t1);
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1;
      const px = -dz / len * w / 2, pz = dx / len * w / 2;
      polys.push(flatPoly([
        [ax + px, terrainHeight(ax, az) + 0.16, az + pz],
        [bx + px, terrainHeight(bx, bz) + 0.16, bz + pz],
        [bx - px, terrainHeight(bx, bz) + 0.16, bz - pz],
        [ax - px, terrainHeight(ax, az) + 0.16, az - pz],
      ], dirt));
    }
  };
  lane(VILLAGE.x - 330, VILLAGE.z + 6, VILLAGE.x + 340, VILLAGE.z - 14, 10);
  lane(VILLAGE.x + 8, VILLAGE.z - 320, VILLAGE.x - 12, VILLAGE.z + 300, 10);
  lane(560, 2050, 980, 1930, 9);
  const cropCols = ['#c9a44e', '#7fae4e', '#a8b45c', '#8a9a4a', '#d9b45c'].map(rgb);
  const field = (cx, cz, w, d, yaw) => {
    const a = yaw * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
    const corner = (lx, lz) => {
      const x = cx + lx * c - lz * sn, z = cz + lx * sn + lz * c;
      return [x, terrainHeight(x, z) + 0.55, z];
    };
    polys.push(flatPoly([
      corner(-w / 2, -d / 2), corner(w / 2, -d / 2), corner(w / 2, d / 2), corner(-w / 2, d / 2),
    ], cropCols[(rng() * cropCols.length) | 0]));
  };
  for (let i = 0; i < 9; i++) {
    const ang = rng() * Math.PI * 2, rad = 255 + rng() * 140;
    const x = VILLAGE.x + Math.cos(ang) * rad, z = VILLAGE.z + Math.sin(ang) * rad * 0.85;
    if (terrainHeight(x, z) > 4) field(x, z, 110 + rng() * 90, 70 + rng() * 60, rng() * 50 - 25);
  }
  for (let i = 0; i < 6; i++) {
    const x = 520 + rng() * 480, z = 1880 + rng() * 330;
    if (terrainHeight(x, z) > 4 && Math.hypot(x - 750, z - 1980) > 120) {
      field(x, z, 100 + rng() * 80, 64 + rng() * 54, rng() * 44 - 22);
    }
  }
  return { polys, lighthouseLamp: [LIGHTHOUSE.x, ly + 49.5, LIGHTHOUSE.z] };
}

// Mail pads: painted target circles with a crate glyph, plus corner flags.
export function buildMailPads() {
  const polys = [];
  for (const pad of MAIL_PADS) {
    const y = terrainHeight(pad.x, pad.z) + 0.22;
    const ring = (r, col) => {
      const pts = [];
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        pts.push([pad.x + Math.cos(a) * r, y, pad.z + Math.sin(a) * r]);
      }
      polys.push(flatPoly(pts, col));
    };
    ring(pad.r, rgb('#f4f1e6'));
    ring(pad.r * 0.78, rgb('#c8402e'));
    ring(pad.r * 0.5, rgb('#f4f1e6'));
    ring(pad.r * 0.26, rgb('#f2c14e'));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const fx = pad.x + Math.cos(a) * (pad.r + 4), fz = pad.z + Math.sin(a) * (pad.r + 4);
      const fy = terrainHeight(fx, fz);
      polys.push(...buildBox(fx, fy, fz, 0.5, 9, 0.5, 0, rgb('#d8d3c4'), rgb('#d8d3c4')));
      polys.push(flatPoly([[fx, fy + 9, fz], [fx + 5, fy + 7.8, fz], [fx, fy + 6.6, fz]], rgb('#f2c14e')));
    }
  }
  return polys;
}

// Pine forest scattered where the ground is green and not built on.
export function buildForest() {
  const rng = makeRng(777);
  const trees = [];
  let guard = 0;
  while (trees.length < 680 && guard++ < 6000) {
    const x = -3600 + rng() * 7200, z = -3600 + rng() * 7200;
    const h = terrainHeight(x, z);
    if (h < 5 || h > 120) continue;
    if (Math.abs(z - RUNWAY.z) < 150 && Math.abs(x) < 680) continue; // keep the strip clear
    if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 290) continue;
    if (MAIL_PADS.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + 26)) continue;
    const slope = Math.abs(terrainHeight(x + 24, z) - h) + Math.abs(terrainHeight(x, z + 24) - h);
    if (slope > 17) continue;
    trees.push({ x, y: h - 0.5, z, s: 0.75 + rng() * 0.9, tone: rng() });
  }
  return trees;
}

export function treePolys(tree) {
  const { x, y, z, s } = tree;
  const green = mixColor(rgb('#2f6b3c'), rgb('#4d8a44'), tree.tone);
  return [
    ...buildBox(x, y, z, 1.1 * s, 4.5 * s, 1.1 * s, 0, rgb('#6b4a33'), rgb('#6b4a33')),
    ...buildCone(x, y + 3.4 * s, z, 5.2 * s, 11 * s, 6, green),
    ...buildCone(x, y + 9.5 * s, z, 3.6 * s, 9 * s, 6, shadeColor(green, 1.12)),
  ];
}

// Dawn clouds: soft billboard clusters the renderer draws as sprites.
export function buildClouds() {
  const rng = makeRng(31337);
  const clouds = [];
  for (let i = 0; i < 46; i++) {
    const puffs = [];
    const n = 4 + (rng() * 4 | 0);
    for (let k = 0; k < n; k++) {
      puffs.push({ dx: (rng() - 0.5) * 190, dy: (rng() - 0.5) * 30, r: 70 + rng() * 105 });
    }
    clouds.push({
      x: -4200 + rng() * 8400,
      y: 430 + rng() * 380,
      z: -4200 + rng() * 8400,
      puffs,
      warm: rng(),
    });
  }
  return clouds;
}

// The stranded fishing boat for the rescue mission, bobbing at anchor.
export function buildBoatPolys(time) {
  const bob = Math.sin(time * 0.9) * 0.55;
  const tilt = Math.sin(time * 0.7 + 1) * 2.4;
  const a = (BOAT.heading * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const local = (lx, ly, lz) => [
    BOAT.x + lx * c - lz * s,
    ly + bob + lx * Math.sin(tilt * Math.PI / 180),
    BOAT.z + lx * s + lz * c,
  ];
  const hull = rgb('#7a4a38'), trim = rgb('#f2e3c2'), cabin = rgb('#e6dcc4');
  const polys = [
    poly([local(-16, 1, -4.5), local(13, 1, -4.5), local(19, 4.5, 0), local(13, 1, 4.5), local(-16, 1, 4.5)], hull),
    poly([local(-16, 4.6, -4.8), local(13, 4.6, -4.8), local(19.5, 6.4, 0), local(13, 4.6, 4.8), local(-16, 4.6, 4.8)], trim),
    poly([local(-16, 1, -4.5), local(-16, 4.6, -4.8), local(-16, 4.6, 4.8), local(-16, 1, 4.5)], hull),
    poly([local(13, 1, -4.5), local(19, 4.5, 0), local(19.5, 6.4, 0), local(13, 4.6, -4.8)], hull),
    poly([local(19, 4.5, 0), local(13, 1, 4.5), local(13, 4.6, 4.8), local(19.5, 6.4, 0)], hull),
  ];
  const cab = buildBox(0, 0, 0, 11, 6.5, 7.5, 0, cabin, rgb('#b8452f'))
    .map((p) => ({ ...p, pts: p.pts.map(([lx, ly, lz]) => local(lx - 4, ly + 4.6, lz)) }));
  polys.push(...cab);
  // Mast + boom + a furled sail.
  polys.push(poly([local(6, 4.6, -0.35), local(6, 4.6, 0.35), local(6, 24, 0.35), local(6, 24, -0.35)], rgb('#6b4a33')));
  polys.push(poly([local(6, 23.4, 0), local(-8, 9, 0), local(6, 9.6, 0)], rgb('#e8dfca')));
  return polys;
}
