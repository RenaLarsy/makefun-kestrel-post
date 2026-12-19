// hud-instruments.js — the lit instrument layer over the chase view: airspeed
// and altitude tapes, compass strip, artificial horizon, throttle/fuel/hull
// gauges, warning lamps, mission panel and the archipelago minimap. Type is
// deliberately big and high-contrast so it reads at a glance, mid-bank.

import { clamp, wrapHeading, DEG } from './math3d.js';
import { ISLANDS, RUNWAY, MAIL_PADS, BOAT } from './archipelago.js';
import { altitudeFeet, speedKnots, heightAboveGround } from './flight-model.js';
import { MISSIONS, RING_COURSE, missionObjective, missionTarget, formatTime } from './missions.js';
import { projectForHud } from './renderer3d.js';

const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';
const PANEL = 'rgba(10,16,30,0.62)';
const PANEL_EDGE = 'rgba(255,196,130,0.42)';
const CREAM = '#fdf3dd';
const AMBER = '#ffb02e';
const CYAN = '#7fe3e0';
const RED = '#ff5040';
const GREEN = '#5ee08a';

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.4;
  ctx.stroke();
}
function text(ctx, str, x, y, size, col = CREAM, align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = col;
  ctx.fillText(str, x, y);
}

// Vertical tape (airspeed knots / altitude feet) with a big current-value box.
function drawTape(ctx, x, y, w, h, value, step, pxPerUnit, label, col, dangerBelow = null) {
  panel(ctx, x, y, w, h, 10);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.clip();
  const midY = y + h / 2;
  const first = Math.floor((value - (h / 2) / pxPerUnit) / step) * step;
  for (let v = first; v < value + (h / 2) / pxPerUnit + step; v += step) {
    if (v < 0) continue;
    const ty = midY - (v - value) * pxPerUnit;
    const major = Math.round(v / step) % 2 === 0;
    ctx.strokeStyle = dangerBelow !== null && v < dangerBelow ? RED : 'rgba(253,243,221,0.75)';
    ctx.lineWidth = major ? 2.4 : 1.4;
    ctx.beginPath();
    ctx.moveTo(x + w - (major ? 22 : 13), ty);
    ctx.lineTo(x + w - 4, ty);
    ctx.stroke();
    if (major) text(ctx, String(Math.round(v)), x + 8, ty, 19, CREAM, 'left', 700);
  }
  if (dangerBelow !== null) { // red arc band under stall speed
    const dy = midY - (dangerBelow - value) * pxPerUnit;
    ctx.fillStyle = 'rgba(255,64,48,0.30)';
    ctx.fillRect(x + w - 10, Math.max(dy, y), 6, y + h - Math.max(dy, y));
  }
  ctx.restore();
  // Current value box with pointer.
  const bw = w + 14, bh = 44, bx = x - 7, by = y + h / 2 - bh / 2;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 8);
  ctx.fillStyle = 'rgba(8,12,24,0.92)';
  ctx.fill();
  ctx.strokeStyle = col;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  text(ctx, String(Math.round(value)), bx + bw / 2, by + bh / 2 + 1, 30, col, 'center', 800);
  text(ctx, label, x + w / 2, y - 15, 16, col, 'center', 800);
}

// Compass strip across the top: cardinal letters, ticks, heading box.
function drawCompass(ctx, cx, y, w, heading) {
  panel(ctx, cx - w / 2, y, w, 52, 10);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cx - w / 2, y, w, 52, 10);
  ctx.clip();
  const pxPerDeg = w / 110;
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -70; d <= 70; d += 5) {
    const hd = wrapHeading(Math.round((heading + d) / 5) * 5);
    const off = ((hd - heading + 540) % 360) - 180;
    const x = cx + off * pxPerDeg;
    if (x < cx - w / 2 + 6 || x > cx + w / 2 - 6) continue;
    if (names[hd]) {
      text(ctx, names[hd], x, y + 20, hd % 90 === 0 ? 24 : 17, hd === 0 ? AMBER : CREAM, 'center', 800);
    } else if (hd % 30 === 0) {
      text(ctx, String(hd / 10).padStart(2, '0'), x, y + 20, 16, 'rgba(253,243,221,0.8)', 'center', 700);
    }
    ctx.strokeStyle = 'rgba(253,243,221,0.65)';
    ctx.lineWidth = hd % 30 === 0 ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y + 36);
    ctx.lineTo(x, y + 46);
    ctx.stroke();
  }
  ctx.restore();
  // Lubber line + numeric heading.
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(cx - 9, y + 52);
  ctx.lineTo(cx + 9, y + 52);
  ctx.lineTo(cx, y + 64);
  ctx.closePath();
  ctx.fill();
  panel(ctx, cx - 44, y + 62, 88, 36, 8);
  text(ctx, `${String(Math.round(wrapHeading(heading))).padStart(3, '0')}°`, cx, y + 81, 24, AMBER, 'center', 800);
}

// Artificial horizon ball with pitch ladder and bank pointer.
export function drawHorizon(ctx, cx, cy, r, pitch, roll) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-roll * DEG);
  const pitchPx = clamp(pitch, -32, 32) * (r / 34);
  ctx.translate(0, pitchPx);
  const sky = ctx.createLinearGradient(0, -r * 1.6, 0, 0);
  sky.addColorStop(0, '#3d6ea8');
  sky.addColorStop(1, '#9fc6dd');
  ctx.fillStyle = sky;
  ctx.fillRect(-r * 1.7, -r * 1.7, r * 3.4, r * 1.7);
  const gnd = ctx.createLinearGradient(0, 0, 0, r * 1.6);
  gnd.addColorStop(0, '#a9713f');
  gnd.addColorStop(1, '#6e4525');
  ctx.fillStyle = gnd;
  ctx.fillRect(-r * 1.7, 0, r * 3.4, r * 1.7);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-r * 1.7, 0);
  ctx.lineTo(r * 1.7, 0);
  ctx.stroke();
  ctx.lineWidth = 1.8;
  ctx.font = `700 ${r * 0.3}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  for (const p of [-20, -10, 10, 20]) {
    const ly = -p * (r / 34);
    const w = p % 20 === 0 ? r * 0.62 : r * 0.4;
    ctx.beginPath();
    ctx.moveTo(-w / 2, ly);
    ctx.lineTo(w / 2, ly);
    ctx.stroke();
    ctx.fillText(String(Math.abs(p)), w / 2 + r * 0.24, ly + 4);
  }
  ctx.restore();
  // Fixed aircraft symbol + bezel + bank ticks.
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy);
  ctx.lineTo(cx - r * 0.2, cy);
  ctx.lineTo(cx - r * 0.2, cy + r * 0.14);
  ctx.moveTo(cx + r * 0.62, cy);
  ctx.lineTo(cx + r * 0.2, cy);
  ctx.lineTo(cx + r * 0.2, cy + r * 0.14);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(253,243,221,0.85)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  for (const b of [-60, -30, 0, 30, 60]) {
    const a = (b - 90) * DEG;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2));
    ctx.lineTo(cx + Math.cos(a) * (r - (b === 0 ? 14 : 9)), cy + Math.sin(a) * (r - (b === 0 ? 14 : 9)));
    ctx.stroke();
  }
  // Bank pointer.
  const pa = (-90 - roll) * DEG;
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(pa) * (r - 16), cy + Math.sin(pa) * (r - 16));
  ctx.lineTo(cx + Math.cos(pa + 0.09) * (r - 3), cy + Math.sin(pa + 0.09) * (r - 3));
  ctx.lineTo(cx + Math.cos(pa - 0.09) * (r - 3), cy + Math.sin(pa - 0.09) * (r - 3));
  ctx.closePath();
  ctx.fill();
}

// Horizontal gauge bar with label and value.
function drawGauge(ctx, x, y, w, label, frac, col, valueText) {
  text(ctx, label, x, y, 16, 'rgba(253,243,221,0.9)', 'left', 800);
  const bx = x + 74, bw = w - 74 - 52;
  ctx.beginPath();
  ctx.roundRect(bx, y - 9, bw, 18, 5);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(bx + 2, y - 7, Math.max(0, (bw - 4) * clamp(frac, 0, 1)), 14, 4);
  ctx.fillStyle = col;
  ctx.fill();
  text(ctx, valueText, x + w, y, 17, col, 'right', 800);
}

// Minimap: islands, strip, pads, boat, rings, target and the Kestrel arrow.
function drawMinimap(ctx, x, y, size, game) {
  const { plane, mission, time } = game;
  panel(ctx, x, y, size, size, 14);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, 14);
  ctx.clip();
  const seaGrad = ctx.createLinearGradient(x, y, x + size, y + size);
  seaGrad.addColorStop(0, '#1d4e63');
  seaGrad.addColorStop(1, '#2a6b74');
  ctx.fillStyle = seaGrad;
  ctx.fillRect(x, y, size, size);
  const RANGE = 3400;
  const mx = (wx) => x + size / 2 + (wx / RANGE) * (size / 2);
  const mz = (wz) => y + size / 2 + (wz / RANGE) * (size / 2);
  const ms = (m) => (m / RANGE) * (size / 2);
  for (const isl of ISLANDS) {
    ctx.beginPath();
    ctx.ellipse(mx(isl.x), mz(isl.z), ms(isl.r * 0.82), ms(isl.r * 0.82), 0, 0, Math.PI * 2);
    ctx.fillStyle = '#5d9a52';
    ctx.fill();
    ctx.strokeStyle = 'rgba(233,205,147,0.8)';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (isl.h > 200) {
      ctx.beginPath();
      ctx.ellipse(mx(isl.x), mz(isl.z), ms(isl.r * 0.34), ms(isl.r * 0.34), 0, 0, Math.PI * 2);
      ctx.fillStyle = '#eef3f6';
      ctx.fill();
    }
  }
  // Runway.
  ctx.strokeStyle = '#f4f1e6';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(mx(RUNWAY.x1), mz(RUNWAY.z));
  ctx.lineTo(mx(RUNWAY.x2), mz(RUNWAY.z));
  ctx.stroke();
  text(ctx, '09', mx(RUNWAY.x1) - 4, mz(RUNWAY.z) + 13, 13, CREAM, 'center', 800);
  // Pads, boat, rings.
  if (mission.id === 'mail') {
    for (const pad of MAIL_PADS) {
      const done = mission.padsDone[pad.id];
      ctx.beginPath();
      ctx.arc(mx(pad.x), mz(pad.z), done ? 6 : 7 + Math.sin(time * 4) * 1.6, 0, Math.PI * 2);
      ctx.fillStyle = done ? GREEN : AMBER;
      ctx.fill();
      ctx.strokeStyle = '#10203a';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  if (mission.id === 'rescue') {
    ctx.beginPath();
    ctx.arc(mx(BOAT.x), mz(BOAT.z), 7 + Math.sin(time * 5) * 2, 0, Math.PI * 2);
    ctx.fillStyle = RED;
    ctx.fill();
    text(ctx, 'SOS', mx(BOAT.x), mz(BOAT.z) - 15, 13, '#ffb0a0', 'center', 800);
  }
  if (mission.id === 'rings') {
    RING_COURSE.forEach((ring, i) => {
      if (i < mission.nextRing) return;
      ctx.beginPath();
      ctx.arc(mx(ring.x), mz(ring.z), i === mission.nextRing ? 8 : 5, 0, Math.PI * 2);
      ctx.strokeStyle = i === mission.nextRing ? AMBER : 'rgba(127,227,224,0.75)';
      ctx.lineWidth = i === mission.nextRing ? 3.4 : 2;
      ctx.stroke();
      if (i === mission.nextRing) text(ctx, String(i + 1), mx(ring.x), mz(ring.z), 13, AMBER, 'center', 800);
    });
  }
  // North arrow.
  text(ctx, 'N', x + size - 17, y + 19, 17, CREAM, 'center', 800);
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(x + size - 17, y + 27);
  ctx.lineTo(x + size - 22, y + 38);
  ctx.lineTo(x + size - 12, y + 38);
  ctx.closePath();
  ctx.fill();
  // The Kestrel arrow, rotated to heading.
  const px = clamp(mx(plane.pos[0]), x + 12, x + size - 12);
  const pz = clamp(mz(plane.pos[2]), y + 12, y + size - 12);
  ctx.save();
  ctx.translate(px, pz);
  ctx.rotate(plane.heading * DEG);
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.lineTo(8.5, 9);
  ctx.lineTo(0, 4.5);
  ctx.lineTo(-8.5, 9);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#c8402e';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.restore();
  ctx.restore();
  text(ctx, 'ARCHIPELAGO', x + 12, y + 18, 14, 'rgba(253,243,221,0.85)', 'left', 800);
}

function wrapText(ctx, str, maxWidth, size, weight = 700) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  const words = str.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = trial;
  }
  if (line) lines.push(line);
  return lines;
}

// The whole chase-view HUD. `view` is { cam, focal } from the renderer so the
// target diamond can sit exactly on the objective in the 3D scene.
export function drawHud(ctx, width, height, game, view, opts = {}) {
  const { plane, mission, time } = game;
  const s = height / 720;

  // Mission panel, top-left.
  const def = MISSIONS.find((m) => m.id === mission.id);
  const pw = 392 * s;
  panel(ctx, 18 * s, 18 * s, pw, 118 * s, 14);
  text(ctx, def.name, 36 * s, 44 * s, 27 * s, AMBER, 'left', 800);
  const clock = mission.id === 'rings'
    ? `${formatTime(mission.elapsed)} / par ${formatTime(def.par)}`
    : formatTime(mission.elapsed);
  text(ctx, clock, 18 * s + pw - 16 * s, 44 * s, 22 * s, CREAM, 'right', 800);
  const objectiveLines = wrapText(ctx, missionObjective(mission), pw - 36 * s, 19 * s);
  objectiveLines.slice(0, 2).forEach((line, i) => {
    text(ctx, line, 36 * s, (76 + i * 25) * s, 19 * s, CREAM, 'left', 600);
  });
  if (mission.id !== 'free') {
    text(ctx, `SCORE ${mission.score}`, 18 * s + pw - 16 * s, 112 * s, 19 * s, CYAN, 'right', 800);
  }

  drawCompass(ctx, width / 2, 16 * s, 470 * s, plane.heading);

  // Warning lamps under the compass.
  const lamps = [];
  if (plane.stalled) lamps.push({ label: 'STALL', col: RED, flash: true });
  if (!plane.gearDown && heightAboveGround(plane) < 130 && plane.speed < 46) {
    lamps.push({ label: 'GEAR UP', col: AMBER, flash: false });
  }
  if (plane.fuel < 18 && plane.fuel > 0) lamps.push({ label: 'FUEL LOW', col: RED, flash: true });
  if (plane.fuel <= 0) lamps.push({ label: 'ENGINE OUT', col: RED, flash: true });
  if (plane.hull < 45) lamps.push({ label: 'HULL', col: AMBER, flash: false });
  let lampX = width / 2 - (lamps.length * 128 * s) / 2;
  for (const lamp of lamps) {
    const on = !lamp.flash || Math.sin(time * 9) > -0.25;
    ctx.beginPath();
    ctx.roundRect(lampX, 128 * s, 118 * s, 38 * s, 8);
    ctx.fillStyle = on ? lamp.col : 'rgba(40,20,20,0.75)';
    ctx.fill();
    text(ctx, lamp.label, lampX + 59 * s, 148 * s, 20 * s, on ? '#1a0f0a' : lamp.col, 'center', 800);
    lampX += 128 * s;
  }

  if (opts.minimal) { drawObjectiveAndBanners(ctx, width, height, game, view, s); return; }
  // Tapes: airspeed left (red band under stall), altitude right.
  drawTape(ctx, 34 * s, height / 2 - 150 * s, 92 * s, 300 * s,
    speedKnots(plane), 10, 2.5 * s, 'KNOTS', AMBER, 41);
  drawTape(ctx, width - 126 * s, height / 2 - 150 * s, 92 * s, 300 * s,
    altitudeFeet(plane), 100, 0.34 * s, 'FEET', CYAN);
  // Vertical speed readout under the altitude tape.
  const vsFpm = Math.round(plane.vspeed * 196.85 / 50) * 50;
  panel(ctx, width - 140 * s, height / 2 + 168 * s, 120 * s, 40 * s, 9);
  text(ctx, `${vsFpm > 0 ? '▲' : vsFpm < 0 ? '▼' : '■'} ${Math.abs(vsFpm)} fpm`,
    width - 80 * s, height / 2 + 189 * s, 19 * s, vsFpm < -700 ? RED : CREAM, 'center', 800);

  // Bottom-left cluster: horizon + gauges.
  const clusterY = height - 196 * s;
  panel(ctx, 18 * s, clusterY, 404 * s, 178 * s, 14);
  drawHorizon(ctx, 102 * s, clusterY + 89 * s, 72 * s, plane.pitch, plane.roll);
  const gx = 196 * s, gw = 208 * s;
  drawGauge(ctx, gx, clusterY + 38 * s, gw, 'THR', plane.throttle, AMBER,
    `${Math.round(plane.throttle * 100)}%`);
  drawGauge(ctx, gx, clusterY + 76 * s, gw, 'FUEL', plane.fuel / 100,
    plane.fuel < 18 ? RED : GREEN, `${Math.round(plane.fuel)}%`);
  drawGauge(ctx, gx, clusterY + 114 * s, gw, 'HULL', plane.hull / 100,
    plane.hull < 45 ? RED : CYAN, `${Math.round(plane.hull)}%`);
  text(ctx, plane.gearDown ? 'GEAR ▼ DOWN' : 'GEAR ▲ UP', gx + 2, clusterY + 152 * s, 16.5 * s,
    plane.gearDown ? GREEN : AMBER, 'left', 800);
  if (mission.id === 'mail') {
    text(ctx, `CRATES ${mission.cratesAboard}`, gx + gw, clusterY + 152 * s, 16.5 * s, AMBER, 'right', 800);
  }

  drawMinimap(ctx, width - 238 * s, height - 238 * s, 220 * s, game);

  drawObjectiveAndBanners(ctx, width, height, game, view, s);
}

function drawObjectiveAndBanners(ctx, width, height, game, view, s) {
  const { plane, mission, time } = game;
  // Objective diamond pinned to the target in the 3D world.
  const target = missionTarget(mission, plane);
  if (target && view) {
    const p = projectForHud(view.cam, view.focal, width, height, [target.x, target.y, target.z]);
    const dist = Math.round(Math.hypot(plane.pos[0] - target.x, plane.pos[2] - target.z));
    if (p && p.x > -80 && p.x < width + 80 && p.y > -60 && p.y < height + 60) {
      const r = 17 * s + Math.sin(time * 4) * 3 * s;
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 3.4 * s;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - r);
      ctx.lineTo(p.x + r, p.y);
      ctx.lineTo(p.x, p.y + r);
      ctx.lineTo(p.x - r, p.y);
      ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = AMBER;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.6 * s, 0, Math.PI * 2);
      ctx.fill();
      text(ctx, `${target.label} · ${dist} m`, p.x, p.y - r - 17 * s, 19 * s, AMBER, 'center', 800);
    } else {
      // Off-screen: an edge arrow pointing the way to turn.
      const bearing = Math.atan2(target.x - plane.pos[0], -(target.z - plane.pos[2])) / DEG;
      const rel = ((bearing - plane.heading + 540) % 360) - 180;
      const ex = clamp(width / 2 + rel * 4.4 * s, 170 * s, width - 170 * s);
      ctx.fillStyle = AMBER;
      ctx.beginPath();
      ctx.moveTo(ex, 196 * s);
      ctx.lineTo(ex - 13 * s, 222 * s);
      ctx.lineTo(ex + 13 * s, 222 * s);
      ctx.closePath();
      ctx.fill();
      text(ctx, `${target.label} ${dist} m`, ex, 242 * s, 18 * s, AMBER, 'center', 800);
    }
  }

  // Mission message banner, centre-low.
  if (mission.message && time < mission.messageUntil) {
    const msg = mission.message;
    ctx.font = `800 ${24 * s}px ${FONT}`;
    const w = ctx.measureText(msg).width + 48 * s;
    panel(ctx, width * 0.53 - w / 2, height - 112 * s, w, 48 * s, 12);
    text(ctx, msg, width * 0.53, height - 87 * s, 24 * s, '#ffe2ae', 'center', 800);
  }

  // Transient centre banner (touchdown grades, liftoff, warnings from game).
  if (game.banner && time < game.banner.until) {
    ctx.font = `800 ${40 * s}px ${FONT}`;
    const w = ctx.measureText(game.banner.text).width + 72 * s;
    panel(ctx, width / 2 - w / 2, height * 0.30, w, 68 * s, 14);
    text(ctx, game.banner.text, width / 2, height * 0.30 + 35 * s, 40 * s, game.banner.col || CREAM, 'center', 800);
    if (game.banner.sub) {
      text(ctx, game.banner.sub, width / 2, height * 0.30 + 92 * s, 22 * s, '#ffe2ae', 'center', 700);
    }
  }
}
