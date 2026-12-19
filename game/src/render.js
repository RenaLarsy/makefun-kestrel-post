// EMBERLINE renderer: a software 3D painter on a 2D canvas. Heightfield
// island, emissive lava, lit village, runway lights, glowing rings, ash and
// embers, lightning in the front — all polygons, depth-sorted, no assets.

import { terrainHeight, groundColour, buildings, RUNWAY, VOLCANO, PADS } from './world.js';
import { forward } from './flight.js';

export function makeCamera(p, mode, t) {
  const [fx, fz] = forward(p);
  let pos, look;
  if (mode === 'cockpit') {
    pos = [p.x + fx * 4, p.y + 2.2, p.z + fz * 4];
    look = [p.x + fx * 220, p.y + 2.2 + Math.sin(p.pitch) * 220, p.z + fz * 220];
  } else {
    const back = 35, up = 11.5;
    pos = [p.x - fx * back, p.y + up, p.z - fz * back];
    const ground = terrainHeight(pos[0], pos[2]);
    if (pos[1] < ground + 6) pos[1] = ground + 6;
    look = [p.x + fx * 90, p.y + 4 + Math.sin(p.pitch) * 70, p.z + fz * 90];
  }
  const f = norm(sub(look, pos));
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  return { pos, f, r, u, bank: mode === 'cockpit' ? p.bank : p.bank * 0.45, t };
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function norm(a) { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }

export function projector(cam, W, H) {
  const focal = H * 1.05;
  const cosB = Math.cos(-cam.bank), sinB = Math.sin(-cam.bank);
  return (pt) => {
    const rel = sub(pt, cam.pos);
    const cz = dot(rel, cam.f);
    if (cz < 2) return null;
    let cx = dot(rel, cam.r), cy = dot(rel, cam.u);
    const rx = cx * cosB - cy * sinB, ry = cx * sinB + cy * cosB;
    return [W / 2 + rx / cz * focal, H / 2 - ry / cz * focal, cz];
  };
}

function poly(ctx, project, pts, fill) {
  const sp = pts.map(project);
  if (sp.some((s) => !s)) return;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(sp[0][0], sp[0][1]);
  for (let i = 1; i < sp.length; i++) ctx.lineTo(sp[i][0], sp[i][1]);
  ctx.closePath(); ctx.fill();
}

const shade = (rgb, k, glow) => {
  const c = rgb.map((v, i) => Math.min(255, Math.round(v * k + (glow ? rgb[i] * glow * 0.85 : 0))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
};

export function drawSky(ctx, W, H, cam, state) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  const flash = state.lightning;
  g.addColorStop(0, flash > 0.4 ? '#3a3f66' : '#0a0d26');
  g.addColorStop(0.45, flash > 0.4 ? '#4a4468' : '#181233');
  g.addColorStop(0.72, '#3a1e33');
  g.addColorStop(1, '#57261f');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // Stars (seeded, fixed) and a moon the ash keeps trying to eat.
  ctx.fillStyle = 'rgba(220,228,255,0.8)';
  let seed = 987654;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < 220; i++) {
    const x = rnd() * W, y = rnd() * H * 0.55, s = rnd() * 1.8;
    ctx.globalAlpha = 0.25 + rnd() * 0.65;
    ctx.fillRect(x, y, s, s);
  }
  ctx.globalAlpha = 1;
  const project = projector(cam, W, H);
  const moon = project([cam.pos[0] + 2600, 1500, cam.pos[2] - 3200]);
  if (moon) {
    const halo = ctx.createRadialGradient(moon[0], moon[1], 4, moon[0], moon[1], 90);
    halo.addColorStop(0, 'rgba(240,244,255,0.95)');
    halo.addColorStop(0.25, 'rgba(200,212,255,0.35)');
    halo.addColorStop(1, 'rgba(200,212,255,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(moon[0], moon[1], 90, 0, 7); ctx.fill();
    ctx.fillStyle = '#eef1ff';
    ctx.beginPath(); ctx.arc(moon[0], moon[1], 21, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(160,170,205,0.5)';
    ctx.beginPath(); ctx.arc(moon[0] - 7, moon[1] + 4, 5, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(moon[0] + 8, moon[1] - 6, 4, 0, 7); ctx.fill();
  }
  // Aurora ribbons over the north horizon — teal against the ember sky.
  for (let band = 0; band < 3; band++) {
    ctx.beginPath();
    for (let x = 0; x <= W; x += 24) {
      const y = H * (0.10 + band * 0.055) + Math.sin(x * 0.006 + state.t * 0.35 + band * 1.8) * 22;
      x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.strokeStyle = `rgba(64,255,196,${0.10 - band * 0.025})`;
    ctx.lineWidth = 9 - band * 2;
    ctx.stroke();
  }
  // Volcano glow on the horizon + lightning bolt when the front fires.
  const glow = project([VOLCANO.x, 620, VOLCANO.z]);
  if (glow) {
    const rg = ctx.createRadialGradient(glow[0], glow[1], 6, glow[0], glow[1], 340);
    rg.addColorStop(0, 'rgba(255,110,40,0.55)');
    rg.addColorStop(1, 'rgba(255,80,30,0)');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(glow[0], glow[1], 340, 0, 7); ctx.fill();
  }
  if (flash > 0.55 && state.bolt) {
    ctx.strokeStyle = 'rgba(235,240,255,0.95)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    state.bolt.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x * W, y * H) : ctx.lineTo(x * W, y * H));
    ctx.stroke();
  }
}

const BUILDINGS = buildings();

export function drawWorld(ctx, W, H, cam, state) {
  const project = projector(cam, W, H);
  const polys = [];
  const push = (pts, fill, glowBoost = 0) => {
    const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length, a[2] + p[2] / pts.length], [0, 0, 0]);
    const rel = sub(c, cam.pos);
    const depth = dot(rel, cam.f);
    if (depth < 4 || depth > 6500) return;
    polys.push({ pts, fill, depth, glowBoost });
  };

  // Sea: one dark sheet with a moon-glitter lane baked into its colour.
  push([[-4200, 0, -4200], [4200, 0, -4200], [4200, 0, 4200], [-4200, 0, 4200]], '#0d1b33');

  // Terrain grid, moonlit from the north-east, lava glowing through.
  const step = 55, ext = 2420;
  const moonDir = norm([0.55, 0.8, -0.45]);
  for (let x = -ext; x < ext; x += step) {
    for (let z = -ext; z < ext; z += step) {
      const corners = [[x, z], [x + step, z], [x + step, z + step], [x, z + step]];
      const pts = corners.map(([cx, cz]) => [cx, terrainHeight(cx, cz), cz]);
      const h = pts.reduce((a, p) => a + p[1], 0) / 4;
      if (h < -14) continue;
      const n = norm(cross(sub(pts[1], pts[0]), sub(pts[3], pts[0])));
      const slope = 1 - Math.abs(n[1]);
      const { rgb, glow } = groundColour(x + step / 2, z + step / 2, h, slope);
      const lit = 0.34 + Math.max(0, dot(n, moonDir)) * 0.85 + state.lightning * 0.5;
      const fog = Math.min(0.55, Math.max(0, (Math.hypot(x - cam.pos[0], z - cam.pos[2]) - 1600) / 4200));
      const jitter = 0.88 + ((Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1 + 1) % 1 * 0.24;
      const fogged = rgb.map((v, i) => v * jitter * (1 - fog) + [26, 22, 44][i] * fog);
      push(pts, shade(fogged, lit, glow));
    }
  }

  // Runway slab, threshold keys, centreline dashes and edge lights.
  const ry = RUNWAY.y + 0.6;
  push([[RUNWAY.x0, ry, RUNWAY.z - 26], [RUNWAY.x1, ry, RUNWAY.z - 26],
        [RUNWAY.x1, ry, RUNWAY.z + 26], [RUNWAY.x0, ry, RUNWAY.z + 26]], '#23242e');
  for (let x = RUNWAY.x0 + 40; x < RUNWAY.x1 - 20; x += 90) {
    push([[x, ry + 0.2, RUNWAY.z - 2], [x + 44, ry + 0.2, RUNWAY.z - 2],
          [x + 44, ry + 0.2, RUNWAY.z + 2], [x, ry + 0.2, RUNWAY.z + 2]], '#cfd4e6');
  }
  for (const endX of [RUNWAY.x0 + 14, RUNWAY.x1 - 14]) {
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const z = RUNWAY.z + i * 6.5;
      push([[endX - 16, ry + 0.2, z - 1.6], [endX + 16, ry + 0.2, z - 1.6],
            [endX + 16, ry + 0.2, z + 1.6], [endX - 16, ry + 0.2, z + 1.6]], '#e8ecff');
    }
  }

  // Coolant pads: painted rings with a beacon of light.
  for (const pad of PADS) {
    const py = terrainHeight(pad.x, pad.z) + 1;
    const ring = [];
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * Math.PI * 2;
      ring.push([pad.x + Math.cos(a) * 34, py, pad.z + Math.sin(a) * 34]);
    }
    push(ring, 'rgba(70,220,255,0.30)');
  }

  // Buildings: dark walls, warm roofs, windows as emissive points later.
  for (const b of BUILDINGS) {
    const base = terrainHeight(b.x, b.z);
    const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2, top = base + b.h;
    push([[x0, top, z0], [x1, top, z0], [x1, top, z1], [x0, top, z1]], '#3a2c34');
    push([[x0, base, z1], [x1, base, z1], [x1, top, z1], [x0, top, z1]], '#241d28');
    push([[x1, base, z0], [x1, base, z1], [x1, top, z1], [x1, top, z0]], '#2c2230');
    push([[x0, base, z0], [x0, base, z1], [x0, top, z1], [x0, top, z0]], '#201a24');
  }

  polys.sort((a, b) => b.depth - a.depth);
  for (const p of polys) poly(ctx, project, p.pts, p.fill);

  // Emissive points: runway edge lights, PAPI, village windows, tower beacon.
  const dot3 = (pt, size, colour) => {
    const s = project(pt);
    if (!s || s[2] > 4200) return;
    const r = Math.max(1.2, size * 320 / s[2]);
    ctx.fillStyle = colour;
    ctx.beginPath(); ctx.arc(s[0], s[1], r, 0, 7); ctx.fill();
  };
  for (let x = RUNWAY.x0; x <= RUNWAY.x1; x += 74) {
    dot3([x, ry + 1.4, RUNWAY.z - 30], 2.2, '#ffd98a');
    dot3([x, ry + 1.4, RUNWAY.z + 30], 2.2, '#ffd98a');
  }
  // PAPI beside the 09 threshold: two white, two red when on profile.
  const papiY = ry + 2;
  ['#ffffff', '#ffffff', '#ff4444', '#ff4444'].forEach((c, i) =>
    dot3([RUNWAY.x0 + 150, papiY, RUNWAY.z - 44 - i * 7], 3.2, c));
  let seed = 424242;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (const b of BUILDINGS) {
    const base = terrainHeight(b.x, b.z);
    const n = Math.floor(b.lit * 7);
    for (let i = 0; i < n; i++) {
      dot3([b.x + (rnd() - 0.5) * b.w * 0.8, base + 4 + rnd() * (b.h - 6), b.z + b.d / 2 + 0.4], 1.7, '#ffca7a');
    }
  }
  if (Math.sin(state.t * 2.6) > 0) dot3([300, terrainHeight(300, RUNWAY.z + 110) + 68, RUNWAY.z + 110], 4, '#7dffb0');
  // Crater embers and the smoke column, lit from below by the lake.
  for (let i = 0; i < 40; i++) {
    const a = rnd() * Math.PI * 2, rr = rnd() * 130;
    const rise = (state.t * (14 + rnd() * 20) + i * 37) % 260;
    dot3([VOLCANO.x + Math.cos(a) * rr * (1 + rise / 300), 560 + rise, VOLCANO.z + Math.sin(a) * rr],
      2.6, rise < 90 ? '#ffb35c' : 'rgba(150,140,160,0.55)');
  }
}

// A glowing ring facing its leg direction; the active one pulses and throws
// a guide beam to the next, cleared ones dim to embers.
export function drawRing(ctx, W, H, cam, ring, prev, status, t) {
  const project = projector(cam, W, H);
  const dir = prev ? norm([ring.x - prev.x, 0, ring.z - prev.z]) : [1, 0, 0];
  const side = [dir[2], 0, -dir[0]];
  const radius = 46;
  const pts = [];
  for (let i = 0; i <= 36; i++) {
    const a = i / 36 * Math.PI * 2;
    pts.push([
      ring.x + side[0] * Math.cos(a) * radius,
      ring.y + Math.sin(a) * radius,
      ring.z + side[2] * Math.cos(a) * radius,
    ]);
  }
  const sp = pts.map(project);
  if (sp.some((s) => !s)) return;
  const pulse = status === 'active' ? 0.75 + Math.sin(t * 5) * 0.25 : 1;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = status === 'active' ? `rgba(255,150,50,${0.28 * pulse})`
    : status === 'done' ? 'rgba(120,90,70,0.35)' : 'rgba(255,170,90,0.4)';
  ctx.lineWidth = status === 'active' ? 15 : 8;
  ctx.beginPath();
  sp.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
  ctx.stroke();
  ctx.strokeStyle = status === 'active' ? '#ffd9a0' : status === 'done' ? '#8a6a52' : '#ffb877';
  ctx.lineWidth = status === 'active' ? 4.5 : 2.5;
  ctx.beginPath();
  sp.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
  ctx.stroke();
  if (status === 'active') {
    const c = project([ring.x, ring.y, ring.z]);
    if (c) {
      ctx.fillStyle = '#ffe9c4';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('▼ NEXT', c[0], c[1] - radius * 320 / Math.max(60, c[2]) - 12);
    }
  }
}

// The plane herself: low-poly, ember-orange over ash white, prop disc,
// blinking nav lights and a landing-light cone. Posed from bank and pitch.
export function drawPlane(ctx, W, H, cam, p, t) {
  const project = projector(cam, W, H);
  const [fx, fz] = forward(p);
  const rx = Math.cos(p.heading), rz = Math.sin(p.heading);
  const cosB = Math.cos(p.bank), sinB = Math.sin(p.bank);
  const cosP = Math.cos(p.pitch), sinP = Math.sin(p.pitch);
  // Local frame: a = along fuselage (nose +), b = right wing, c = up.
  const P = (a, b, c) => {
    const bb = b * cosB - c * sinB, cc = b * sinB + c * cosB;
    return [
      p.x + fx * a * cosP + rx * bb,
      p.y + a * sinP + cc,
      p.z + fz * a * cosP + rz * bb,
    ];
  };
  const faces = [
    // fuselage: nose, cabin roof, tail cone, belly
    { pts: [P(9, 0, 0.4), P(2, 1.5, 1.6), P(-4, 1.2, 1.4), P(-9, 0.3, 1.8)], fill: '#f2e8dc' },
    { pts: [P(9, 0, 0.4), P(-9, 0.3, 1.8), P(-4, -1.2, 1.4), P(2, -1.5, 1.6)], fill: '#e8dcc8' },
    { pts: [P(9, 0, 0.4), P(2, -1.5, -0.8), P(-6, -0.8, -0.4), P(-9, 0, 1.8)], fill: '#c8541e' },
    { pts: [P(9, 0, 0.4), P(-9, 0, 1.8), P(-6, 0.8, -0.4), P(2, 1.5, -0.8)], fill: '#e06424' },
    // canopy
    { pts: [P(4.4, 0, 2.2), P(1.2, 1.15, 2.0), P(-1.6, 0.9, 1.9), P(0.6, 0, 2.7)], fill: '#9fd8ff' },
    { pts: [P(4.4, 0, 2.2), P(0.6, 0, 2.7), P(-1.6, -0.9, 1.9), P(1.2, -1.15, 2.0)], fill: '#7cc0ee' },
    // main wing, ember tips
    { pts: [P(2.3, 1.2, 1.0), P(0.9, 8.8, 2.0), P(-1.9, 8.8, 2.0), P(-2.9, 1.2, 1.0)], fill: '#e06424' },
    { pts: [P(2.3, -1.2, 1.0), P(-2.9, -1.2, 1.0), P(-1.9, -8.8, 2.0), P(0.9, -8.8, 2.0)], fill: '#d85a1e' },
    { pts: [P(1.15, 7.1, 1.86), P(0.9, 8.8, 2.0), P(-1.9, 8.8, 2.0), P(-2.05, 7.1, 1.86)], fill: '#ffd9a0' },
    { pts: [P(1.15, -7.1, 1.86), P(-2.05, -7.1, 1.86), P(-1.9, -8.8, 2.0), P(0.9, -8.8, 2.0)], fill: '#ffd9a0' },
    // tailplane + fin
    { pts: [P(-8.2, 0.4, 2.0), P(-8.8, 3.9, 2.3), P(-10.2, 3.9, 2.3), P(-10, 0.3, 2.0)], fill: '#e06424' },
    { pts: [P(-8.2, -0.4, 2.0), P(-10, -0.3, 2.0), P(-10.2, -3.9, 2.3), P(-8.8, -3.9, 2.3)], fill: '#d85a1e' },
    { pts: [P(-7.6, 0, 2.0), P(-9.8, 0, 6.4), P(-10.6, 0, 2.0)], fill: '#f2e8dc' },
    { pts: [P(-9.8, 0, 6.4), P(-10.1, 0, 4.4), P(-8.9, 0, 4.2)], fill: '#c8541e' },
  ];
  if (p.gear) {
    faces.push(
      { pts: [P(3.4, 1.6, -0.6), P(3.4, 1.6, -3.1), P(2.2, 1.6, -3.1), P(2.2, 1.6, -0.6)], fill: '#2a2a33' },
      { pts: [P(3.4, -1.6, -0.6), P(2.2, -1.6, -0.6), P(2.2, -1.6, -3.1), P(3.4, -1.6, -3.1)], fill: '#23232b' },
      { pts: [P(6.8, 0.35, -0.4), P(6.8, 0.35, -2.9), P(5.8, 0.35, -2.9), P(5.8, 0.35, -0.4)], fill: '#2a2a33' },
    );
  }
  const sorted = faces.map((f) => {
    const c = f.pts.reduce((a, q) => [a[0] + q[0] / 4, a[1] + q[1] / 4, a[2] + q[2] / 4], [0, 0, 0]);
    return { ...f, depth: dot(sub(c, cam.pos), cam.f) };
  }).sort((a, b) => b.depth - a.depth);
  for (const f of sorted) poly(ctx, project, f.pts, f.fill);

  // Prop disc + spinner, exhaust shimmer, nav lights, landing light.
  const nose = project(P(9.6, 0, 0.4));
  if (nose) {
    const r = Math.max(4, 5.4 * 640 / nose[2]);
    ctx.fillStyle = 'rgba(200,210,235,0.16)';
    ctx.beginPath(); ctx.ellipse(nose[0], nose[1], r * 0.32, r, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(220,228,250,0.35)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(nose[0], nose[1], r * 0.32, r, 0, 0, 7); ctx.stroke();
    ctx.fillStyle = '#ffd9a0';
    ctx.beginPath(); ctx.arc(nose[0], nose[1], Math.max(1.6, r * 0.14), 0, 7); ctx.fill();
  }
  const blink = Math.sin(t * 6) > 0.55;
  const light = (pt, colour, size = 3) => {
    const s = project(pt);
    if (!s) return;
    ctx.fillStyle = colour;
    ctx.beginPath(); ctx.arc(s[0], s[1], Math.min(5, Math.max(1.6, size * 55 / s[2])), 0, 7); ctx.fill();
  };
  light(P(-0.5, 8.9, 2.0), '#39ff7a');
  light(P(-0.5, -8.9, 2.0), '#ff4040');
  if (blink) light(P(-10.2, 0, 3.4), '#ffffff', 4);
  if (p.gear) light(P(8.6, 0, -0.2), 'rgba(255,240,200,0.95)', 4.5);
}

// Ash streaks and rain: particles in a box around the camera, wrapped.
export function drawWeather(ctx, W, H, cam, state) {
  const project = projector(cam, W, H);
  const density = state.storm > 0.4 ? 260 : 110;
  ctx.lineWidth = 1.4;
  for (let i = 0; i < density; i++) {
    const seed = i * 2654435761 % 100000;
    const ox = ((seed % 700) - 350 + state.t * (state.storm > 0.4 ? -90 : -26)) % 700;
    const oy = ((seed * 7 % 320) - state.t * (state.storm > 0.4 ? 120 : 26)) % 320;
    const oz = (seed * 13 % 700) - 350;
    const pt = [cam.pos[0] + ox, cam.pos[1] + oy - 60, cam.pos[2] + oz];
    const a = project(pt);
    const b = project([pt[0] + (state.storm > 0.4 ? 7 : 2), pt[1] - (state.storm > 0.4 ? 9 : 2.4), pt[2]]);
    if (!a || !b || a[2] > 900) continue;
    ctx.strokeStyle = state.storm > 0.4 ? 'rgba(190,205,235,0.4)' : 'rgba(210,190,175,0.35)';
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  }
}
