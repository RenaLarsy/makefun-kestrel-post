// renderer3d.js — a software 3D painter for the dawn archipelago. Sky and sun
// are screen-space; everything else (terrain, sea, village, runway, rings,
// boat, crates, the Kestrel herself, clouds, glow lights) becomes polygons or
// sprites in one depth-sorted list, fogged toward the peach horizon. No WebGL,
// no library: canvas 2D and honest trigonometry.

import {
  clamp, lerp, smoothstep, makeCamera, attitudeBasis, toCameraSpace,
  cssColor, mixColor, rgb, DEG,
} from './math3d.js';
import {
  SUN_DIR, FOG_COLOR, RUNWAY, BOAT, MAIL_PADS, terrainHeight,
  buildTerrainMesh, buildSeaGrid, buildGlitterPoints, buildAirfield,
  buildSettlements, buildMailPads, buildForest, treePolys, buildClouds,
  buildBoatPolys,
} from './archipelago.js';
import { buildAircraft } from './aircraft-model.js';
import { RING_COURSE, RING_RADIUS, missionTarget } from './missions.js';

// Build (once) every static thing the renderer paints.
export function createWorld() {
  const airfield = buildAirfield();
  const settlements = buildSettlements();
  const trees = buildForest();
  const treeGeometry = [];
  for (const tree of trees) {
    for (const p of treePolys(tree)) treeGeometry.push({ ...p, cx: tree.x, cy: tree.y, cz: tree.z });
  }
  const staticPolys = [...airfield.polys, ...settlements.polys, ...buildMailPads()];
  for (const p of staticPolys) {
    let cx = 0, cy = 0, cz = 0;
    for (const pt of p.pts) { cx += pt[0]; cy += pt[1]; cz += pt[2]; }
    p.cx = cx / p.pts.length; p.cy = cy / p.pts.length; p.cz = cz / p.pts.length;
  }
  return {
    terrain: buildTerrainMesh(),
    sea: buildSeaGrid(),
    glitter: buildGlitterPoints().filter((g) => terrainHeight(g.x, g.z) < -1),
    staticPolys,
    treeGeometry,
    clouds: buildClouds(),
    labels: airfield.labels,
    edgeLights: airfield.edgeLights,
    papi: airfield.papi,
    sock: airfield.sock,
    lighthouseLamp: settlements.lighthouseLamp,
  };
}

// Soft round sprite for clouds, glow and particles (tinted variants cached).
const spriteCache = {};
function glowSprite(inner, outer) {
  const key = inner + outer;
  if (spriteCache[key]) return spriteCache[key];
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, inner);
  grad.addColorStop(0.38, outer);
  grad.addColorStop(0.78, 'rgba(255,255,255,0.06)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  spriteCache[key] = c;
  return c;
}

// Camera for the current view. Chase sits behind and above, leaning a third
// into the bank; cockpit sits at the pilot's eyes. Smoothing lives on `game`
// so the camera never fights the pilot or snaps between frames.
export function computeCamera(game, width, height) {
  const plane = game.plane;
  const basis = attitudeBasis(plane.heading, plane.pitch, plane.roll);
  const focal = height * 0.88;
  let cam;
  if (game.cameraMode === 'cockpit') {
    const eye = [
      plane.pos[0] + basis.up[0] * 1.62 + basis.fwd[0] * 0.7,
      plane.pos[1] + basis.up[1] * 1.62 + basis.fwd[1] * 0.7,
      plane.pos[2] + basis.up[2] * 1.62 + basis.fwd[2] * 0.7,
    ];
    const target = [
      eye[0] + basis.fwd[0] * 120,
      eye[1] + basis.fwd[1] * 120 - 4,
      eye[2] + basis.fwd[2] * 120,
    ];
    cam = makeCamera(eye, target, plane.roll * 0.92);
    game.camPos = eye;
  } else {
    const back = game.cameraBack || 25, up = game.cameraBack ? 13 : 8;
    const flat = attitudeBasis(plane.heading, plane.pitch * 0.55, 0);
    const desired = [
      plane.pos[0] - flat.fwd[0] * back + flat.right[0] * plane.roll * 0.06,
      plane.pos[1] - flat.fwd[1] * back + up,
      plane.pos[2] - flat.fwd[2] * back + flat.right[2] * plane.roll * 0.06,
    ];
    if (!game.camPos || game.camSnap) game.camPos = desired;
    else {
      const k = 1 - Math.exp(-game.frameDt * 4.2);
      game.camPos = [
        lerp(game.camPos[0], desired[0], k),
        lerp(game.camPos[1], desired[1], k),
        lerp(game.camPos[2], desired[2], k),
      ];
    }
    const groundY = Math.max(0, terrainHeight(game.camPos[0], game.camPos[2])) + 2.4;
    if (game.camPos[1] < groundY) game.camPos[1] = groundY;
    const shift = game.cameraShift || 0;
    const target = [
      plane.pos[0] + basis.fwd[0] * 48 + basis.right[0] * shift,
      plane.pos[1] + basis.fwd[1] * 48 + 2.2 - (game.cameraDrop || 0),
      plane.pos[2] + basis.fwd[2] * 48 + basis.right[2] * shift,
    ];
    cam = makeCamera(game.camPos, target, plane.roll * 0.34);
  }
  game.camSnap = false;
  return { cam, focal };
}

function drawSky(ctx, width, height, cam, focal, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, '#26355e');
  grad.addColorStop(0.34, '#5d6396');
  grad.addColorStop(0.55, '#c97e7d');
  grad.addColorStop(0.72, '#f2a56b');
  grad.addColorStop(0.86, '#ffd9a0');
  grad.addColorStop(1, '#f7c489');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  // Sun disc + halo where the sun direction projects.
  const sunPoint = [
    cam.pos[0] + SUN_DIR[0] * 8000,
    cam.pos[1] + SUN_DIR[1] * 8000,
    cam.pos[2] + SUN_DIR[2] * 8000,
  ];
  const cs = toCameraSpace(cam, sunPoint);
  if (cs[2] > 0) {
    const sx = width / 2 + (cs[0] / cs[2]) * focal;
    const sy = height / 2 - (cs[1] / cs[2]) * focal;
    const halo = glowSprite('rgba(255,214,150,0.95)', 'rgba(255,150,80,0.35)');
    const haloR = height * 0.85;
    ctx.globalAlpha = 0.85;
    ctx.drawImage(halo, sx - haloR, sy - haloR, haloR * 2, haloR * 2);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff3d6';
    ctx.beginPath();
    ctx.arc(sx, sy, height * 0.035, 0, Math.PI * 2);
    ctx.fill();
  }
  // A few high cirrus streaks catching the light.
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = '#ffd9c2';
  for (let i = 0; i < 5; i++) {
    const y = height * (0.08 + i * 0.07) + Math.sin(time * 0.02 + i) * 4;
    const w = width * (0.4 + (i % 3) * 0.18);
    const x = ((i * 379) % width) - w * 0.3;
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y, w / 2, height * 0.012, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// Clip a camera-space polygon against the near plane (z >= near).
function clipNear(pts, near) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const aIn = a[2] >= near, bIn = b[2] >= near;
    if (aIn) out.push(a);
    if (aIn !== bIn) {
      const t = (near - a[2]) / (b[2] - a[2]);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near]);
    }
  }
  return out;
}

// Ring tube geometry: a glowing torus the plane threads.
function ringPolys(ring, col, alpha, pulse) {
  const h = ring.heading * DEG;
  const right = [Math.cos(h), 0, Math.sin(h)];
  const fwd = [Math.sin(h), 0, -Math.cos(h)];
  const SEG = 30, TUBE = 1.7 + pulse * 0.5;
  const polys = [];
  for (let i = 0; i < SEG; i++) {
    const a1 = (i / SEG) * Math.PI * 2, a2 = ((i + 1) / SEG) * Math.PI * 2;
    const centre = (a) => [
      ring.x + right[0] * Math.cos(a) * RING_RADIUS,
      ring.y + Math.sin(a) * RING_RADIUS,
      ring.z + right[2] * Math.cos(a) * RING_RADIUS,
    ];
    const c1 = centre(a1), c2 = centre(a2);
    const off = (c, s) => [c[0] + fwd[0] * TUBE * s, c[1], c[2] + fwd[2] * TUBE * s];
    polys.push({ pts: [off(c1, -1), off(c2, -1), off(c2, 1), off(c1, 1)], col, alpha, glow: 1 });
    const inner = (c, a) => [
      c[0] - right[0] * Math.cos(a) * TUBE, c[1] - Math.sin(a) * TUBE,
      c[2] - right[2] * Math.cos(a) * TUBE,
    ];
    polys.push({ pts: [inner(c1, a1), inner(c2, a2), off(c2, 1), off(c1, 1)], col, alpha: alpha * 0.85, glow: 1 });
  }
  return polys;
}

export function renderScene(ctx, width, height, game) {
  const { world, plane, mission, time } = game;
  const { cam, focal } = computeCamera(game, width, height);
  drawSky(ctx, width, height, cam, focal, time);

  const items = []; // { depth, kind: 'poly'|'cloud'|'dot'|'label', ... }
  const tanH = (width / 2) / focal, tanV = (height / 2) / focal;

  const addPoly = (p) => {
    const camPts = p.pts.map((pt) => toCameraSpace(cam, pt));
    const clipped = clipNear(camPts, 1.1);
    if (clipped.length < 3) return;
    let depth = 0, minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const screen = clipped.map(([cx, cy, cz]) => {
      depth += cz;
      const sx = width / 2 + (cx / cz) * focal;
      const sy = height / 2 - (cy / cz) * focal;
      if (sx < minX) minX = sx;
      if (sx > maxX) maxX = sx;
      if (sy < minY) minY = sy;
      if (sy > maxY) maxY = sy;
      return [sx, sy];
    });
    depth = depth / clipped.length + (p.depthBias || 0);
    if (maxX < -90 || minX > width + 90 || maxY < -90 || minY > height + 90) return;
    items.push({
      kind: 'poly', depth, screen,
      col: p.col, alpha: p.alpha ?? 1, glow: p.glow || 0, noFog: p.noFog,
    });
  };
  const addDot = (pos, radiusPx, colCss, alpha = 1) => {
    const cs = toCameraSpace(cam, pos);
    if (cs[2] < 1) return;
    items.push({
      kind: 'dot', depth: cs[2],
      x: width / 2 + (cs[0] / cs[2]) * focal,
      y: height / 2 - (cs[1] / cs[2]) * focal,
      r: radiusPx, col: colCss, alpha,
    });
  };
  // Cheap frustum cull by a geometry centre before projecting its points.
  const centreVisible = (cx, cy, cz, maxDepth, slack) => {
    const cs = toCameraSpace(cam, [cx, cy, cz]);
    if (cs[2] < -slack || cs[2] > maxDepth) return false;
    const z = Math.max(cs[2], 1);
    return Math.abs(cs[0]) < z * tanH + slack && Math.abs(cs[1]) < z * tanV + slack;
  };

  for (const q of world.sea) if (centreVisible(q.cx, 0, q.cz, 9000, 700)) addPoly(q);
  for (const q of world.terrain) if (centreVisible(q.cx, q.cy, q.cz, 7600, 130)) addPoly(q);
  for (const p of world.staticPolys) if (centreVisible(p.cx, p.cy, p.cz, 5200, 160)) addPoly(p);
  for (const p of world.treeGeometry) if (centreVisible(p.cx, p.cy, p.cz, 2700, 60)) addPoly(p);

  // Sun glitter twinkling on the water.
  for (const g of world.glitter) {
    const d = Math.hypot(g.x - cam.pos[0], g.z - cam.pos[2]);
    if (d > 3000) continue;
    const tw = 0.35 + 0.65 * Math.max(0, Math.sin(time * 2.6 + g.phase));
    addDot([g.x, 0.4, g.z], clamp(1600 / d, 1, 3.4), '#ffcf8f', tw * 0.8);
  }

  // Runway edge lights and the PAPI glidepath lights (white = high, red = low).
  for (const pos of world.edgeLights) {
    const d = Math.hypot(pos[0] - cam.pos[0], pos[2] - cam.pos[2]);
    if (d < 2600) addDot(pos, clamp(2600 / d, 1.6, 5), '#ffe9b0', 0.95);
  }
  {
    const distToThreshold = Math.hypot(plane.pos[0] - RUNWAY.thresholdX, plane.pos[2] - RUNWAY.z);
    const glideDeg = Math.atan2(plane.pos[1] - RUNWAY.y, Math.max(distToThreshold, 1)) / DEG;
    const whites = glideDeg > 3.5 ? 4 : glideDeg > 3.1 ? 3 : glideDeg > 2.8 ? 2 : glideDeg > 2.4 ? 1 : 0;
    world.papi.forEach((pos, i) => {
      const d = Math.hypot(pos[0] - cam.pos[0], pos[2] - cam.pos[2]);
      if (d < 3000) addDot(pos, clamp(3400 / d, 2.4, 7), i < whites ? '#ffffff' : '#ff4030', 1);
    });
  }
  // Lighthouse lamp + slow rotating beam.
  {
    const lamp = world.lighthouseLamp;
    const d = Math.hypot(lamp[0] - cam.pos[0], lamp[2] - cam.pos[2]);
    if (d < 5200) {
      addDot(lamp, clamp(5200 / d, 3, 11), '#ffe9a8', 1);
      const beamA = time * 0.55;
      const dir = [Math.cos(beamA), -0.045, Math.sin(beamA)];
      const end = [lamp[0] + dir[0] * 620, lamp[1] + dir[1] * 620, lamp[2] + dir[2] * 620];
      const side = [-dir[2] * 46, 0, dir[0] * 46];
      addPoly({
        pts: [lamp, [end[0] + side[0], end[1], end[2] + side[2]], [end[0] - side[0], end[1], end[2] - side[2]]],
        col: rgb('#ffe9a8'), alpha: 0.13, glow: 1,
      });
    }
  }
  // Windsock: orange cone streaming downwind (wind from the west today).
  {
    const { top } = world.sock;
    const flap = Math.sin(time * 6) * 0.5;
    const tip = [top[0] + 7.5, top[1] - 1.1 + flap * 0.4, top[2] + flap];
    addPoly({ pts: [[top[0], top[1] + 1, top[2]], [top[0], top[1] - 1, top[2]], tip], col: rgb('#e86a2e') });
    addPoly({ pts: [[top[0] + 2.6, top[1] + 0.62, top[2]], [top[0] + 2.6, top[1] - 0.78, top[2]],
      [top[0] + 5, top[1] - 0.5 + flap * 0.25, top[2] + flap * 0.6]], col: rgb('#f4f1e6') });
  }

  // Mission rings: next one amber and pulsing, the rest faint teal promises.
  if (mission.id === 'rings') {
    RING_COURSE.forEach((ring, i) => {
      if (i < mission.nextRing) return;
      const d = Math.hypot(ring.x - cam.pos[0], ring.z - cam.pos[2]);
      if (d > 5600) return;
      const isNext = i === mission.nextRing;
      const pulse = isNext ? 0.5 + 0.5 * Math.sin(time * 4) : 0;
      const col = isNext ? rgb('#ffb02e') : rgb('#3fa8a0');
      for (const p of ringPolys(ring, col, isNext ? 0.96 : 0.4, pulse)) addPoly(p);
      if (isNext) addDot([ring.x, ring.y, ring.z], 7 + pulse * 5, '#ffd98a', 0.9);
    });
  }
  // Mail pads get a soft beacon column so they read from altitude.
  if (mission.id === 'mail') {
    for (const pad of MAIL_PADS) {
      if (mission.padsDone[pad.id]) continue;
      const gy = terrainHeight(pad.x, pad.z);
      const pulse = 0.5 + 0.5 * Math.sin(time * 3 + pad.x);
      for (const rot of [0, 1]) {
        const dx = rot ? 0 : 5, dz = rot ? 5 : 0;
        addPoly({
          pts: [[pad.x - dx, gy, pad.z - dz], [pad.x + dx, gy, pad.z + dz],
            [pad.x + dx, gy + 150, pad.z + dz], [pad.x - dx, gy + 150, pad.z - dz]],
          col: rgb('#ffd98a'), alpha: 0.15 + pulse * 0.08, glow: 1,
        });
      }
      addDot([pad.x, gy + 8, pad.z], 6 + pulse * 4, '#ffd98a', 0.95);
    }
  }
  // The stranded boat and her red flare, climbing and sputtering.
  if (mission.id === 'rescue' || game.alwaysBoat) {
    for (const p of buildBoatPolys(time)) addPoly(p);
    const flareY = 46 + Math.sin(time * 0.8) * 9;
    addDot([BOAT.x, flareY, BOAT.z], 10 + Math.sin(time * 9) * 2.5, '#ff5040', 1);
    addDot([BOAT.x, flareY, BOAT.z], 22, '#ff8060', 0.35);
    addPoly({
      pts: [[BOAT.x - 1.2, 6, BOAT.z], [BOAT.x + 1.2, 6, BOAT.z], [BOAT.x + 1.2, flareY, BOAT.z], [BOAT.x - 1.2, flareY, BOAT.z]],
      col: rgb('#ff9a80'), alpha: 0.2, glow: 1,
    });
  }

  // Falling mail crates under their little parachutes, with a ground shadow
  // that makes the drop point readable from the cockpit.
  for (const crate of game.crates) {
    const [x, y, z] = crate.pos;
    const gy = Math.max(0, terrainHeight(x, z));
    const shadowR = clamp(9 - (y - gy) * 0.03, 2.5, 9);
    const shadow = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      shadow.push([x + Math.cos(a) * shadowR, gy + 0.35, z + Math.sin(a) * shadowR]);
    }
    addPoly({ pts: shadow, col: rgb('#1c2420'), alpha: 0.34, depthBias: -20 });
    const sway = Math.sin(time * 2.2 + crate.seed) * 0.8;
    const cx = x + sway;
    addPoly({ pts: [[cx - 2, y - 2, z - 2], [cx + 2, y - 2, z - 2], [cx + 2, y + 2, z - 2], [cx - 2, y + 2, z - 2]], col: rgb('#a9805a'), depthBias: -30 });
    addPoly({ pts: [[cx + 2, y - 2, z + 2], [cx - 2, y - 2, z + 2], [cx - 2, y + 2, z + 2], [cx + 2, y + 2, z + 2]], col: rgb('#8a6a48'), depthBias: -30 });
    addPoly({ pts: [[cx - 2, y + 2, z - 2], [cx + 2, y + 2, z - 2], [cx + 2, y + 2, z + 2], [cx - 2, y + 2, z + 2]], col: rgb('#c09a6a'), depthBias: -30 });
    addPoly({ pts: [[cx - 1.75, y - 0.3, z - 1.72], [cx + 1.75, y - 0.3, z - 1.72], [cx + 1.75, y + 0.3, z - 1.72], [cx - 1.75, y + 0.3, z - 1.72]], col: rgb('#c8402e'), depthBias: -30 });
    if (!crate.landed) {
      // Canopy: a red/white dome of facets above the crate.
      const canopyY = y + 6.4;
      for (let i = 0; i < 8; i++) {
        const a1 = (i / 8) * Math.PI * 2, a2 = ((i + 1) / 8) * Math.PI * 2;
        addPoly({
          pts: [
            [cx + Math.cos(a1) * 5.6, canopyY, z + Math.sin(a1) * 5.6],
            [cx + Math.cos(a2) * 5.6, canopyY, z + Math.sin(a2) * 5.6],
            [cx, canopyY + 3.1, z],
          ],
          col: i % 2 ? rgb('#f4f1e6') : rgb('#c8402e'), depthBias: -30,
        });
      }
    }
  }

  // The Kestrel herself, plus her ground shadow (the landing-height cue).
  {
    const gy = Math.max(0, terrainHeight(plane.pos[0], plane.pos[2]));
    const agl = plane.pos[1] - gy;
    if (agl < 260) {
      const r = clamp(11 - agl * 0.028, 3.4, 11);
      const shadow = [];
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        shadow.push([plane.pos[0] + Math.cos(a) * r * 1.5, gy + 0.4, plane.pos[2] + Math.sin(a) * r]);
      }
      addPoly({ pts: shadow, col: rgb('#16201c'), alpha: clamp(0.42 - agl * 0.0013, 0.08, 0.42), depthBias: -20 });
    }
    const aircraft = buildAircraft(plane, game.controls, time);
    for (const p of aircraft.polys) addPoly(p);
    for (const light of aircraft.lights) addDot(light.pos, light.r, light.col, 0.95);
  }

  // Clouds as soft sprites, warm underneath from the sunrise.
  for (const cloud of world.clouds) {
    const cs = toCameraSpace(cam, [cloud.x, cloud.y, cloud.z]);
    if (cs[2] < 60 || cs[2] > 8200) continue;
    const sx = width / 2 + (cs[0] / cs[2]) * focal;
    const sy = height / 2 - (cs[1] / cs[2]) * focal;
    if (sx < -420 || sx > width + 420 || sy < -260 || sy > height + 200) continue;
    items.push({
      kind: 'cloud', depth: cs[2], x: sx, y: sy,
      scale: focal / cs[2], puffs: cloud.puffs, warm: cloud.warm,
    });
  }

  // Particles: dust, spray, smoke, celebration confetti — all soft dots.
  for (const pt of game.particles) {
    const cs = toCameraSpace(cam, pt.pos);
    if (cs[2] < 1.5) continue;
    items.push({
      kind: 'dot', depth: cs[2],
      x: width / 2 + (cs[0] / cs[2]) * focal,
      y: height / 2 - (cs[1] / cs[2]) * focal,
      r: clamp(pt.size * focal / cs[2], 1, 46),
      col: pt.col, alpha: clamp(pt.life / pt.maxLife, 0, 1) * (pt.alpha ?? 0.8),
    });
  }

  // Painted labels: runway numbers lying on the asphalt, the hangar sign.
  for (const label of world.labels) {
    const cs = toCameraSpace(cam, label.pos);
    if (cs[2] < 4 || cs[2] > 2400) continue;
    const sx = width / 2 + (cs[0] / cs[2]) * focal;
    const sy = height / 2 - (cs[1] / cs[2]) * focal;
    if (sx < -200 || sx > width + 200 || sy < -120 || sy > height + 120) continue;
    let angle = 0;
    if (!label.upright) {
      const dirA = (label.rot * DEG);
      const ahead = [label.pos[0] + Math.sin(dirA) * 10, label.pos[1], label.pos[2] - Math.cos(dirA) * 10];
      const ca = toCameraSpace(cam, ahead);
      if (ca[2] > 1) {
        const ax = width / 2 + (ca[0] / ca[2]) * focal;
        const ay = height / 2 - (ca[1] / ca[2]) * focal;
        angle = Math.atan2(ay - sy, ax - sx) + Math.PI / 2;
      }
    }
    items.push({
      kind: 'label', depth: cs[2], x: sx, y: sy, angle,
      text: label.text, size: label.size * focal / cs[2],
      squash: label.upright ? 1 : 0.42,
    });
  }

  // --- paint far to near -------------------------------------------------------
  items.sort((a, b) => b.depth - a.depth);
  const cloudSprite = glowSprite('rgba(255,240,226,0.85)', 'rgba(255,190,160,0.32)');
  const cloudShade = glowSprite('rgba(214,205,226,0.8)', 'rgba(150,140,180,0.3)');
  for (const item of items) {
    if (item.kind === 'poly') {
      let col = item.col;
      if (!item.noFog) {
        const fog = smoothstep(850, 6400, item.depth) * 0.84;
        if (fog > 0.01) col = mixColor(col, FOG_COLOR, fog);
      }
      ctx.fillStyle = cssColor(col, item.alpha);
      ctx.beginPath();
      ctx.moveTo(item.screen[0][0], item.screen[0][1]);
      for (let i = 1; i < item.screen.length; i++) ctx.lineTo(item.screen[i][0], item.screen[i][1]);
      ctx.closePath();
      ctx.fill();
    } else if (item.kind === 'dot') {
      if (item.x < -60 || item.x > width + 60 || item.y < -60 || item.y > height + 60) continue;
      ctx.globalAlpha = item.alpha;
      ctx.fillStyle = item.col;
      ctx.beginPath();
      ctx.arc(item.x, item.y, item.r, 0, Math.PI * 2);
      ctx.fill();
      if (item.r > 3.4) { // halo
        ctx.globalAlpha = item.alpha * 0.28;
        ctx.beginPath();
        ctx.arc(item.x, item.y, item.r * 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (item.kind === 'cloud') {
      const sprite = item.warm > 0.45 ? cloudSprite : cloudShade;
      ctx.globalAlpha = clamp(0.95 - item.depth / 8000, 0.26, 0.72);
      for (const puff of item.puffs) {
        const r = puff.r * item.scale;
        if (r < 2) continue;
        ctx.drawImage(sprite, item.x + puff.dx * item.scale - r, item.y - puff.dy * item.scale - r * 0.78, r * 2, r * 1.56);
      }
      ctx.globalAlpha = 1;
    } else if (item.kind === 'label') {
      if (item.size < 5) continue;
      ctx.save();
      ctx.translate(item.x, item.y);
      ctx.rotate(item.angle);
      ctx.scale(1, item.squash);
      ctx.font = `800 ${item.size}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(244,241,230,0.92)';
      ctx.fillText(item.text, 0, 0);
      ctx.restore();
    }
  }

  // Gentle vignette to seat the scene.
  const vig = ctx.createRadialGradient(width / 2, height / 2, height * 0.52, width / 2, height / 2, height * 1.05);
  vig.addColorStop(0, 'rgba(20,16,40,0)');
  vig.addColorStop(1, 'rgba(20,16,40,0.30)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  return { cam, focal };
}

// Project a world point for HUD markers (target beacon diamond etc.).
export function projectForHud(cam, focal, width, height, pos) {
  const cs = toCameraSpace(cam, pos);
  if (cs[2] < 2) return null;
  return {
    x: width / 2 + (cs[0] / cs[2]) * focal,
    y: height / 2 - (cs[1] / cs[2]) * focal,
    depth: cs[2],
  };
}
