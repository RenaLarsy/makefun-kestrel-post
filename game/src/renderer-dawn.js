// renderer-dawn.js — the software-3D painter: sunrise sky and sun glitter,
// the heightfield archipelago, runway 09/27 with PAPI and windsock, village,
// lighthouse, trees, rings, mail pads, thermals, boat and flare. Bright and
// legible first: dawn colours, warm fog, nothing hidden in murk.

import { clamp, lerp, cssColour, applyFog, hash2, seeded } from './math-camera.js';
import {
  terrainHeight, terrainColour, RUNWAY, VILLAGE, LIGHTHOUSE, BOAT,
  HANGAR, TOWER, TREES, HOUSES, BARNS, CLOUDS, GULLS, THERMALS, windAt,
} from './world-archipelago.js';
import { RINGS, PADS } from './missions-jobs.js';
import { papiState } from './flight-model.js';

// --- Terrain mesh, built once ---------------------------------------------
const GRID = { x0: -7600, x1: 7600, z0: -6800, z1: 6800, step: 170 };
const COLS = Math.round((GRID.x1 - GRID.x0) / GRID.step) + 1;
const ROWS = Math.round((GRID.z1 - GRID.z0) / GRID.step) + 1;
const heights = new Float32Array(COLS * ROWS);
const quadColours = [];
for (let j = 0; j < ROWS; j++) {
  for (let i = 0; i < COLS; i++) {
    const x = GRID.x0 + i * GRID.step;
    const z = GRID.z0 + j * GRID.step;
    heights[j * COLS + i] = terrainHeight(x, z);
  }
}
for (let j = 0; j < ROWS - 1; j++) {
  for (let i = 0; i < COLS - 1; i++) {
    const x = GRID.x0 + (i + 0.5) * GRID.step;
    const z = GRID.z0 + (j + 0.5) * GRID.step;
    const h00 = heights[j * COLS + i], h10 = heights[j * COLS + i + 1];
    const h01 = heights[(j + 1) * COLS + i], h11 = heights[(j + 1) * COLS + i + 1];
    const h = (h00 + h10 + h01 + h11) / 4;
    const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / GRID.step;
    let colour;
    if (h < 0.4) {
      // Sea: dawn teal brightening toward the sunrise side, patchy swell.
      const swell = hash2(i * 3, j * 3);
      const east = clamp((x + 4000) / 11000, 0, 1);
      colour = [
        Math.round(lerp(52, 96, east) + swell * 22),
        Math.round(lerp(150, 196, east) + swell * 18),
        Math.round(lerp(196, 216, east)),
      ];
    } else {
      colour = terrainColour(x, z, h, slope);
      // East-facing facets catch first light; west facets stay cool.
      const facing = clamp(0.5 + (h00 - h10) / 60, 0.25, 1.15);
      colour = colour.map((c) => Math.min(255, Math.round(c * (0.82 + facing * 0.28))));
    }
    quadColours.push(colour);
  }
}

function drawSky(ctx, camera, time) {
  const { w, h } = camera;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#5fb2ef');
  grad.addColorStop(0.38, '#9fd4f7');
  grad.addColorStop(0.62, '#ffe3b3');
  grad.addColorStop(0.78, '#ffc98f');
  grad.addColorStop(1, '#ffb37e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // The sun, low in the east, with a warm halo. Heading east flies into it.
  const sun = camera.projectDirection(0.94, 0.16, 0.28);
  if (sun) {
    const halo = ctx.createRadialGradient(sun.x, sun.y, 10, sun.x, sun.y, h * 0.62);
    halo.addColorStop(0, 'rgba(255,246,200,0.95)');
    halo.addColorStop(0.18, 'rgba(255,214,140,0.55)');
    halo.addColorStop(1, 'rgba(255,190,120,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, h * 0.052, 0, Math.PI * 2);
    ctx.fillStyle = '#fff7d6';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, h * 0.04, 0, Math.PI * 2);
    ctx.fillStyle = '#fffdf2';
    ctx.fill();
  }

  // Dawn clouds: white puffs with peach undersides, drifting east.
  for (const cloud of CLOUDS) {
    const drift = ((time * 7 + cloud.x + 9500) % 19000) - 9500;
    const p = camera.project(drift, cloud.y, cloud.z);
    if (!p || p.depth > 15000) continue;
    const r = cloud.r * p.scale * 0.72;
    if (r < 6 || p.x < -r * 2 || p.x > w + r * 2 || p.y < -r || p.y > h) continue;
    const rand = seeded(Math.floor(cloud.seed * 100));
    for (let k = 0; k < cloud.puffs; k++) {
      const ox = (k / cloud.puffs - 0.5) * r * 1.7;
      const oy = Math.sin(k * 2.1 + cloud.seed) * r * 0.13;
      const pr = r * (0.34 + rand() * 0.3);
      ctx.beginPath();
      ctx.ellipse(p.x + ox, p.y + oy + pr * 0.24, pr, pr * 0.42, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,196,150,0.75)';
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(p.x + ox, p.y + oy, pr, pr * 0.46, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,252,248,0.92)';
      ctx.fill();
    }
  }
}

function drawTerrain(ctx, camera) {
  // Project the vertex grid once, then paint quads far to near.
  const projected = new Array(COLS * ROWS);
  for (let j = 0; j < ROWS; j++) {
    const z = GRID.z0 + j * GRID.step;
    for (let i = 0; i < COLS; i++) {
      const x = GRID.x0 + i * GRID.step;
      const h = Math.max(heights[j * COLS + i], 0);
      projected[j * COLS + i] = camera.project(x, h, z);
    }
  }
  const quads = [];
  for (let j = 0; j < ROWS - 1; j++) {
    for (let i = 0; i < COLS - 1; i++) {
      const a = projected[j * COLS + i];
      const b = projected[j * COLS + i + 1];
      const c = projected[(j + 1) * COLS + i + 1];
      const d = projected[(j + 1) * COLS + i];
      if (!a || !b || !c || !d) continue;
      const depth = (a.depth + c.depth) / 2;
      if (depth > 13500) continue;
      if (a.x < -260 && b.x < -260 && c.x < -260 && d.x < -260) continue;
      if (a.x > camera.w + 260 && b.x > camera.w + 260) continue;
      quads.push({ a, b, c, d, depth, colour: quadColours[j * (COLS - 1) + i] });
    }
  }
  quads.sort((p, q) => q.depth - p.depth);
  for (const q of quads) {
    ctx.beginPath();
    ctx.moveTo(q.a.x, q.a.y);
    ctx.lineTo(q.b.x, q.b.y);
    ctx.lineTo(q.c.x, q.c.y);
    ctx.lineTo(q.d.x, q.d.y);
    ctx.closePath();
    ctx.fillStyle = cssColour(applyFog(q.colour, q.depth));
    ctx.fill();
  }
}

// A flat polygon on the ground (runway, pads, fields) from world corners.
function groundPoly(ctx, camera, corners, fill, lift = 1.2) {
  const pts = corners.map(([x, z]) => camera.project(x, terrainHeight(x, z) + lift, z));
  if (pts.some((p) => !p)) return null;
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  return pts;
}

function line3d(ctx, camera, a, b, stroke, width = 2) {
  const pa = camera.project(a[0], a[1], a[2]);
  const pb = camera.project(b[0], b[1], b[2]);
  if (!pa || !pb) return;
  ctx.beginPath();
  ctx.moveTo(pa.x, pa.y);
  ctx.lineTo(pb.x, pb.y);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width;
  ctx.stroke();
}

function drawRunway(ctx, camera, plane, time) {
  const L = RUNWAY.length / 2, W = RUNWAY.width / 2, y = RUNWAY.elevation;
  const depth = camera.depthOf(0, y, 0);
  if (depth < -600 || depth > 12000) return;
  // Apron and strip.
  groundPoly(ctx, camera, [[-L - 90, -120], [L + 90, -120], [L + 90, 120], [-L - 90, 120]], '#b9c4c9', 0.7);
  const strip = [[-L, -W], [L, -W], [L, W], [-L, W]]
    .map(([x, z]) => camera.project(x, y + 1.4, z));
  if (strip.some((p) => !p)) return;
  ctx.beginPath();
  strip.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = '#4a5560';
  ctx.fill();
  ctx.strokeStyle = '#f4f7f8';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Centreline dashes, threshold keys, touchdown bars, edge lights.
  for (let x = -L + 70; x < L - 40; x += 90) {
    line3d(ctx, camera, [x, y + 2, 0], [x + 42, y + 2, 0], '#ffffff', Math.max(1.5, 2600 / Math.max(depth, 300)));
  }
  for (const endX of [-L + 26, L - 26]) {
    for (let k = -2; k <= 2; k++) {
      line3d(ctx, camera, [endX - 22, y + 2, k * 11], [endX + 22, y + 2, k * 11], '#ffffff', 3);
    }
  }
  for (const bx of [-L + 150, -L + 230, L - 150, L - 230]) {
    line3d(ctx, camera, [bx, y + 2, -17], [bx, y + 2, -7], '#ffffff', 3);
    line3d(ctx, camera, [bx, y + 2, 7], [bx, y + 2, 17], '#ffffff', 3);
  }
  // Runway numbers, drawn as bold screen text anchored to the thresholds.
  for (const [num, x] of [['09', -L + 95], ['27', L - 95]]) {
    const p = camera.project(x, y + 2, 0);
    if (p && p.depth < 4200) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.font = `900 ${clamp(46 * p.scale, 9, 64)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillText(num, 0, 0);
      ctx.restore();
    }
  }
  for (let x = -L; x <= L; x += 98) {
    for (const z of [-W - 7, W + 7]) {
      const p = camera.project(x, y + 3, z);
      if (!p) continue;
      const r = clamp(2.6 * p.scale, 1.2, 6);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#ffe9a8';
      ctx.fill();
    }
  }

  // PAPI lamps left of the 09 threshold, live from the glidepath maths.
  const papi = papiState(plane) || { whites: 2 };
  for (let i = 0; i < 4; i++) {
    const p = camera.project(-L + 90, y + 5, -W - 26 - i * 13);
    if (!p) continue;
    const r = clamp(4.2 * p.scale, 2, 11);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r + 2, 0, Math.PI * 2);
    ctx.fillStyle = '#26303a';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = i < papi.whites ? '#ffffff' : '#ff4438';
    ctx.fill();
  }

  // Windsock streaming with the dawn westerly, plus hangar and tower.
  const wind = windAt(time);
  const sockBase = camera.project(-120, y + 4, 118);
  const sockTop = camera.project(-120, y + 34, 118);
  if (sockBase && sockTop) {
    ctx.beginPath();
    ctx.moveTo(sockBase.x, sockBase.y);
    ctx.lineTo(sockTop.x, sockTop.y);
    ctx.strokeStyle = '#e8eef2';
    ctx.lineWidth = 3;
    ctx.stroke();
    const flap = Math.sin(time * 6) * 0.12;
    const tip = camera.project(
      -120 + wind.x * 4.4, y + 32 + flap * 10, 118 + wind.z * 4.4,
    );
    if (tip) {
      ctx.beginPath();
      ctx.moveTo(sockTop.x, sockTop.y);
      ctx.lineTo(tip.x, tip.y);
      ctx.strokeStyle = '#ff7a2e';
      ctx.lineWidth = clamp(7 * sockTop.scale, 2, 10);
      ctx.stroke();
    }
  }
  drawBox(ctx, camera, HANGAR.x, y, HANGAR.z, 120, 34, 84, 0, [214, 226, 232], [90, 120, 140]);
  drawBox(ctx, camera, TOWER.x, y, TOWER.z, 34, 74, 34, 0, [250, 246, 236], [196, 84, 64]);
  drawBox(ctx, camera, TOWER.x, y + 74, TOWER.z, 46, 20, 46, 0, [70, 110, 140], [50, 80, 105]);
}

// One building: walls, a pitched roof, lit windows when close enough.
export function drawBox(ctx, camera, x, groundY, z, w, tall, d, rot, wall, roof) {
  const depth = camera.depthOf(x, groundY + tall / 2, z);
  if (depth < 4 || depth > 9500) return;
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const corner = (lx, ly, lz) => [
    x + lx * cos - lz * sin, groundY + ly, z + lx * sin + lz * cos,
  ];
  const hw = w / 2, hd = d / 2;
  const faces = [
    { pts: [corner(-hw, 0, -hd), corner(hw, 0, -hd), corner(hw, tall, -hd), corner(-hw, tall, -hd)], shade: 0.86 },
    { pts: [corner(hw, 0, -hd), corner(hw, 0, hd), corner(hw, tall, hd), corner(hw, tall, -hd)], shade: 1.0 },
    { pts: [corner(hw, 0, hd), corner(-hw, 0, hd), corner(-hw, tall, hd), corner(hw, tall, hd)], shade: 0.94 },
    { pts: [corner(-hw, 0, hd), corner(-hw, 0, -hd), corner(-hw, tall, -hd), corner(-hw, tall, hd)], shade: 0.78 },
  ];
  const drawn = [];
  for (const face of faces) {
    const pts = face.pts.map(([px, py, pz]) => camera.project(px, py, pz));
    if (pts.some((p) => !p)) continue;
    drawn.push({ pts, shade: face.shade, depth: pts[0].depth });
  }
  drawn.sort((a, b) => b.depth - a.depth);
  for (const face of drawn) {
    ctx.beginPath();
    face.pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    const c = applyFog(wall.map((v) => Math.round(v * face.shade)), depth);
    ctx.fillStyle = cssColour(c);
    ctx.fill();
  }
  // Pitched roof: two slabs meeting at a ridge.
  const ridgeY = tall + Math.min(w, d) * 0.42;
  const roofFaces = [
    [corner(-hw - 3, tall, -hd - 3), corner(hw + 3, tall, -hd - 3), corner(hw + 3, ridgeY, 0), corner(-hw - 3, ridgeY, 0)],
    [corner(hw + 3, tall, hd + 3), corner(-hw - 3, tall, hd + 3), corner(-hw - 3, ridgeY, 0), corner(hw + 3, ridgeY, 0)],
  ];
  for (const face of roofFaces) {
    const pts = face.map(([px, py, pz]) => camera.project(px, py, pz));
    if (pts.some((p) => !p)) continue;
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = cssColour(applyFog(roof, depth));
    ctx.fill();
  }
  // Lit windows: warm dots that say "people are awake down there".
  if (depth < 2600) {
    const centre = camera.project(x, groundY + tall * 0.55, z);
    if (centre) {
      ctx.fillStyle = '#ffd977';
      const s = clamp(3.2 * centre.scale, 1.4, 5);
      for (let i = -1; i <= 1; i++) {
        ctx.fillRect(centre.x + i * s * 3.4 - s / 2, centre.y - s / 2, s, s * 1.3);
      }
    }
  }
}

function drawVillageAndFarms(ctx, camera) {
  const items = [];
  for (const house of HOUSES) items.push({ ...house, kind: 'house' });
  for (const barn of BARNS) items.push({ ...barn, kind: 'barn' });
  items.sort((a, b) => camera.depthOf(b.x, b.h, b.z) - camera.depthOf(a.x, a.h, a.z));
  for (const item of items) {
    if (item.kind === 'house') {
      drawBox(ctx, camera, item.x, item.h, item.z, item.w, item.tall, item.d, item.rot, item.wall, item.roof);
    } else {
      drawBox(ctx, camera, item.x, item.h, item.z, item.w, item.tall, item.d, item.rot, [198, 74, 60], [120, 52, 44]);
    }
  }
  // Church spire on the green.
  const cx = VILLAGE.x + 40, cz = VILLAGE.z - 60;
  const base = terrainHeight(cx, cz);
  drawBox(ctx, camera, cx, base, cz, 34, 52, 34, 0.2, [252, 248, 238], [90, 110, 140]);
  const tip = camera.project(cx, base + 118, cz);
  const foot = camera.project(cx, base + 58, cz);
  if (tip && foot && tip.depth < 8000) {
    ctx.beginPath();
    ctx.moveTo(foot.x - 9 * foot.scale, foot.y);
    ctx.lineTo(tip.x, tip.y);
    ctx.lineTo(foot.x + 9 * foot.scale, foot.y);
    ctx.closePath();
    ctx.fillStyle = '#5a6e8c';
    ctx.fill();
  }
}

function drawLighthouse(ctx, camera, time) {
  const ground = terrainHeight(LIGHTHOUSE.x, LIGHTHOUSE.z);
  const depth = camera.depthOf(LIGHTHOUSE.x, ground + 50, LIGHTHOUSE.z);
  if (depth < 4 || depth > 12000) return;
  const bands = 6;
  for (let i = 0; i < bands; i++) {
    const y0 = ground + (LIGHTHOUSE.towerHeight / bands) * i;
    const y1 = ground + (LIGHTHOUSE.towerHeight / bands) * (i + 1);
    const r0 = 17 - i * 1.1, r1 = 17 - (i + 1) * 1.1;
    const a = camera.project(LIGHTHOUSE.x - r0, y0, LIGHTHOUSE.z);
    const b = camera.project(LIGHTHOUSE.x + r0, y0, LIGHTHOUSE.z);
    const c = camera.project(LIGHTHOUSE.x + r1, y1, LIGHTHOUSE.z);
    const d = camera.project(LIGHTHOUSE.x - r1, y1, LIGHTHOUSE.z);
    if (!a || !b || !c || !d) continue;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fillStyle = cssColour(applyFog(i % 2 ? [244, 248, 250] : [222, 62, 52], depth));
    ctx.fill();
  }
  const lamp = camera.project(LIGHTHOUSE.x, ground + LIGHTHOUSE.towerHeight + 9, LIGHTHOUSE.z);
  if (lamp) {
    const r = clamp(9 * lamp.scale, 3, 20);
    ctx.beginPath();
    ctx.arc(lamp.x, lamp.y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe98a';
    ctx.fill();
    ctx.strokeStyle = '#33404c';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Rotating beam, soft in the dawn.
    const ang = time * 0.55;
    const beamEnd = camera.project(
      LIGHTHOUSE.x + Math.sin(ang) * 1500,
      ground + LIGHTHOUSE.towerHeight - 30,
      LIGHTHOUSE.z + Math.cos(ang) * 1500,
    );
    if (beamEnd) {
      const grad = ctx.createLinearGradient(lamp.x, lamp.y, beamEnd.x, beamEnd.y);
      grad.addColorStop(0, 'rgba(255,240,170,0.5)');
      grad.addColorStop(1, 'rgba(255,240,170,0)');
      ctx.beginPath();
      ctx.moveTo(lamp.x, lamp.y);
      ctx.lineTo(beamEnd.x, beamEnd.y - 26 * beamEnd.scale);
      ctx.lineTo(beamEnd.x, beamEnd.y + 26 * beamEnd.scale);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
    }
  }
}

function drawTrees(ctx, camera) {
  for (const tree of TREES) {
    const p = camera.project(tree.x, tree.h, tree.z);
    if (!p || p.depth > 5200 || p.x < -40 || p.x > camera.w + 40) continue;
    const size = clamp((20 + tree.r * 16) * p.scale, 2, 64);
    if (size < 3) continue;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - size);
    ctx.lineTo(p.x - size * 0.34, p.y);
    ctx.lineTo(p.x + size * 0.34, p.y);
    ctx.closePath();
    ctx.fillStyle = cssColour(applyFog(tree.r > 0.5 ? [46, 116, 66] : [62, 140, 76], p.depth));
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - size * 1.18);
    ctx.lineTo(p.x - size * 0.22, p.y - size * 0.55);
    ctx.lineTo(p.x + size * 0.22, p.y - size * 0.55);
    ctx.closePath();
    ctx.fillStyle = cssColour(applyFog([58, 150, 84], p.depth));
    ctx.fill();
  }
}

// A gold ring: two hoops and a soft glow, the next one pulsing.
function drawRing(ctx, camera, ring, state, time) {
  const centre = camera.project(ring.x, ring.y, ring.z);
  if (!centre || centre.depth > 11000) return;
  // Ring faces the incoming course direction: use camera-right/up basis
  // projected from world offsets perpendicular to the view for readability.
  const pts = [];
  for (let i = 0; i <= 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    // Circle in the plane facing the pilot's approach (east-west course).
    const p = camera.project(
      ring.x + Math.sin(a) * 4,
      ring.y + Math.cos(a) * ring.r,
      ring.z + Math.sin(a) * ring.r,
    );
    if (!p) return;
    pts.push(p);
  }
  const pulse = state === 'next' ? 1 + Math.sin(time * 4) * 0.16 : 1;
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  if (state === 'next') {
    ctx.strokeStyle = 'rgba(255,190,60,0.35)';
    ctx.lineWidth = clamp(17 * centre.scale * pulse, 4, 30);
    ctx.stroke();
  }
  ctx.strokeStyle = state === 'done' ? 'rgba(120,220,160,0.75)'
    : state === 'next' ? '#ffb52e' : 'rgba(255,205,110,0.8)';
  ctx.lineWidth = clamp(6.5 * centre.scale, 2, 13);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = clamp(2 * centre.scale, 1, 4);
  ctx.stroke();
  if (state === 'next' && centre.depth < 2600) {
    ctx.font = `800 ${clamp(15 * centre.scale, 11, 22)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7a4b00';
    ctx.fillText('NEXT RING', centre.x, centre.y - ring.r * centre.scale - 12);
  }
}

function drawPads(ctx, camera, job, time) {
  PADS.forEach((pad, index) => {
    const y = terrainHeight(pad.x, pad.z);
    const centre = camera.project(pad.x, y + 2, pad.z);
    if (!centre || centre.depth > 10000) return;
    const active = job && job.id === 'mail' && job.next === index;
    const done = job && job.id === 'mail' && job.delivered.includes(index);
    for (const [r, fill] of [[pad.r, active ? '#ff7a59' : '#e8eef2'], [pad.r * 0.62, '#ffffff'], [pad.r * 0.3, active ? '#ff4438' : '#ffb52e']]) {
      const pts = [];
      for (let i = 0; i <= 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const p = camera.project(pad.x + Math.cos(a) * r, y + 2.5, pad.z + Math.sin(a) * r);
        if (!p) return;
        pts.push(p);
      }
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.globalAlpha = done ? 0.55 : 0.95;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (active) {
      // Beacon column so the pad reads from altitude.
      const top = camera.project(pad.x, y + 260 + Math.sin(time * 3) * 18, pad.z);
      if (top) {
        ctx.beginPath();
        ctx.moveTo(centre.x, centre.y);
        ctx.lineTo(top.x, top.y);
        ctx.strokeStyle = 'rgba(255,122,89,0.55)';
        ctx.lineWidth = clamp(5 * centre.scale, 2, 9);
        ctx.setLineDash([10, 9]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  });
}

// Thermal columns: translucent rising rings over the sunlit slopes.
function drawThermals(ctx, camera, time, plane) {
  for (const thermal of THERMALS) {
    const base = camera.project(thermal.x, terrainHeight(thermal.x, thermal.z), thermal.z);
    if (!base || base.depth > 9000) continue;
    const inside = Math.hypot(plane.x - thermal.x, plane.z - thermal.z) < thermal.r;
    for (let i = 0; i < 5; i++) {
      const rise = ((time * 55 + i * 190) % 950);
      const y = 60 + rise;
      const r = thermal.r * (0.55 + rise / 1600);
      const pts = [];
      let ok = true;
      for (let k = 0; k <= 20; k++) {
        const a = (k / 20) * Math.PI * 2;
        const p = camera.project(thermal.x + Math.cos(a) * r, y, thermal.z + Math.sin(a) * r);
        if (!p) { ok = false; break; }
        pts.push(p);
      }
      if (!ok) continue;
      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.strokeStyle = inside ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.2)';
      ctx.lineWidth = inside ? 3.4 : 2.2;
      ctx.stroke();
    }
    if (base.depth < 4200) {
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fillText(`THERMAL +${thermal.lift.toFixed(1)}`, base.x, base.y - 8);
    }
  }
}

function drawBoatAndFlare(ctx, camera, time, job) {
  const p = camera.project(BOAT.x, 6, BOAT.z);
  if (!p || p.depth > 13000) return;
  const s = clamp(p.scale, 0.02, 2.4);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(s, s);
  // Hull, cabin, mast.
  ctx.beginPath();
  ctx.moveTo(-58, 0); ctx.lineTo(58, 0); ctx.lineTo(40, 17); ctx.lineTo(-40, 17);
  ctx.closePath();
  ctx.fillStyle = '#c94f42';
  ctx.fill();
  ctx.fillStyle = '#fdf6e8';
  ctx.fillRect(-20, -24, 38, 24);
  ctx.fillStyle = '#33404c';
  ctx.fillRect(-14, -19, 9, 9);
  ctx.fillRect(2, -19, 9, 9);
  ctx.strokeStyle = '#5a4632';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(26, 0); ctx.lineTo(26, -56);
  ctx.stroke();
  ctx.restore();
  // Red flare arcing and smoking — the rescue beacon.
  if (job && job.id === 'rescue' && job.phase !== 'home') {
    const cycle = (time % 3.2) / 3.2;
    const fx = BOAT.x + Math.sin(cycle * 2.4) * 60;
    const fy = 30 + Math.sin(cycle * Math.PI) * 240;
    const flare = camera.project(fx, fy, BOAT.z);
    if (flare) {
      const glow = ctx.createRadialGradient(flare.x, flare.y, 2, flare.x, flare.y, 46);
      glow.addColorStop(0, 'rgba(255,90,70,0.95)');
      glow.addColorStop(1, 'rgba(255,90,70,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(flare.x, flare.y, 46, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(flare.x, flare.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#fff1e8';
      ctx.fill();
    }
  }
}

function drawCrates(ctx, camera, job) {
  if (!job || job.id !== 'mail') return;
  for (const crate of job.crates) {
    const p = camera.project(crate.x, crate.y, crate.z);
    if (!p || p.depth > 8000) continue;
    const s = clamp(p.scale, 0.05, 3);
    ctx.save();
    ctx.translate(p.x + Math.sin(crate.sway) * 6 * s, p.y);
    ctx.scale(s, s);
    if (!crate.landed) {
      // Canopy and lines.
      ctx.beginPath();
      ctx.arc(0, -26, 30, Math.PI, 0);
      ctx.closePath();
      ctx.fillStyle = '#ff7a59';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, -26, 30, Math.PI, 0);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(40,50,60,0.8)';
      ctx.lineWidth = 1.6;
      for (const ox of [-28, -10, 10, 28]) {
        ctx.beginPath();
        ctx.moveTo(ox, -26);
        ctx.lineTo(0, -4);
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#b07a45';
    ctx.fillRect(-11, -4, 22, 18);
    ctx.strokeStyle = '#7a5228';
    ctx.lineWidth = 2;
    ctx.strokeRect(-11, -4, 22, 18);
    ctx.beginPath();
    ctx.moveTo(-11, 5); ctx.lineTo(11, 5);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-6, 0, 12, 7);
    ctx.restore();
  }
}

function drawGulls(ctx, camera, time) {
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 2.2;
  for (const gull of GULLS) {
    const a = time * gull.speed + gull.phase;
    const x = gull.cx + Math.cos(a) * gull.rad;
    const z = gull.cz + Math.sin(a) * gull.rad;
    const p = camera.project(x, gull.cy + Math.sin(time * 1.3 + gull.phase) * 9, z);
    if (!p || p.depth > 4200) continue;
    const s = clamp(7 * p.scale, 2.5, 15);
    const flap = Math.sin(time * 7 + gull.phase * 3) * s * 0.45;
    ctx.beginPath();
    ctx.moveTo(p.x - s, p.y + flap);
    ctx.quadraticCurveTo(p.x - s * 0.3, p.y - s * 0.3, p.x, p.y);
    ctx.quadraticCurveTo(p.x + s * 0.3, p.y - s * 0.3, p.x + s, p.y + flap);
    ctx.stroke();
  }
}

// Route ribbon: a dashed gold path in the sky toward the objective, so the
// next job is never a guessing game.
export function drawRouteRibbon(ctx, camera, plane, target) {
  if (!target) return;
  const steps = 26;
  ctx.save();
  for (let i = 1; i <= steps * 0.85; i++) {
    const t = i / steps;
    const x = lerp(plane.x, target.x, t);
    const z = lerp(plane.z, target.z, t);
    const y = lerp(plane.y, target.y, t) + Math.sin(t * Math.PI) * 26;
    const p = camera.project(x, y, z);
    if (!p) continue;
    const r = clamp(3.4 * p.scale, 1.6, 7);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 ? 'rgba(255,181,46,0.9)' : 'rgba(255,255,255,0.9)';
    ctx.fill();
  }
  ctx.restore();
}

// The whole world, back to front. HUD and aircraft are drawn by the caller.
export function drawWorld(ctx, camera, state) {
  const { plane, job, time } = state;
  drawSky(ctx, camera, time);
  drawTerrain(ctx, camera);
  drawThermals(ctx, camera, time, plane);
  drawPads(ctx, camera, job, time);
  drawRunway(ctx, camera, plane, time);
  drawTrees(ctx, camera);
  drawVillageAndFarms(ctx, camera);
  drawLighthouse(ctx, camera, time);
  drawBoatAndFlare(ctx, camera, time, job);
  if (job && job.id === 'rings') {
    RINGS.forEach((ring, i) => {
      drawRing(ctx, camera, ring, i < job.next ? 'done' : i === job.next ? 'next' : 'later', time);
    });
  } else if (!job) {
    // Title backdrop: show the course waiting.
    RINGS.forEach((ring) => drawRing(ctx, camera, ring, 'later', time));
  }
  drawCrates(ctx, camera, job);
  drawGulls(ctx, camera, time);
}
