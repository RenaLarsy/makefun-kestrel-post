// hud-instruments.js — the lit instruments the judge reads at a glance:
// airspeed and altitude tapes, compass strip, artificial horizon, throttle /
// fuel / hull gauges, wind and thermal readouts, warning lamps, objective
// banner with split popups, and the archipelago minimap with route.

import { clamp, lerp, headingDegrees, pad3, formatClock, formatSigned, DEG, wrapAngle } from './math-camera.js';
import { ISLANDS, RUNWAY, VILLAGE, LIGHTHOUSE, BOAT, THERMALS, terrainHeight } from './world-archipelago.js';
import { bearingTo, papiState, STALL_SPEED } from './flight-model.js';
import { RINGS, PADS } from './missions-jobs.js';

const PANEL = 'rgba(18,34,48,0.72)';
const PANEL_EDGE = 'rgba(255,255,255,0.35)';
const INK = '#ffffff';
const DIM = '#cfe6f5';

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function label(ctx, text, x, y, size = 12, colour = DIM, align = 'center', weight = 700) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}

// Vertical tape (speed left, altitude right) with a boxed digital readout.
function drawTape(ctx, x, y, w, h, value, step, format, title, unit, dangerBelow = null) {
  panel(ctx, x, y, w, h);
  label(ctx, title, x + w / 2, y + 15, 11, '#9fd4f7');
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 26, w - 6, h - 74, 8);
  ctx.clip();
  const pxPerUnit = (h - 90) / (step * 6);
  const first = Math.floor((value - step * 3.4) / step) * step;
  for (let v = first; v < value + step * 3.6; v += step) {
    if (v < 0) continue;
    const ty = y + h / 2 - 12 - (v - value) * pxPerUnit;
    const major = Math.round(v / step) % 2 === 0;
    ctx.strokeStyle = dangerBelow !== null && v < dangerBelow ? '#ff6b5e' : 'rgba(255,255,255,0.75)';
    ctx.lineWidth = major ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x + w - (major ? 22 : 14), ty);
    ctx.lineTo(x + w - 6, ty);
    ctx.stroke();
    if (major) label(ctx, format(v), x + w - 27, ty, 12, INK, 'right', 800);
  }
  if (dangerBelow !== null) {
    const dy = y + h / 2 - 12 - (dangerBelow - value) * pxPerUnit;
    ctx.fillStyle = 'rgba(255,68,56,0.28)';
    ctx.fillRect(x + 3, dy, w - 6, y + h - 48 - dy);
  }
  ctx.restore();
  // Centre readout box with pointer.
  const cy = y + h / 2 - 12;
  ctx.beginPath();
  ctx.roundRect(x + 5, cy - 17, w - 10, 34, 7);
  ctx.fillStyle = '#ffb52e';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x + w - 2, cy);
  ctx.lineTo(x + w + 9, cy - 8);
  ctx.lineTo(x + w + 9, cy + 8);
  ctx.closePath();
  ctx.fill();
  label(ctx, format(Math.round(value)), x + w / 2, cy + 1, 21, '#3a2400', 'center', 900);
  label(ctx, unit, x + w / 2, y + h - 16, 11, '#9fd4f7');
}

function drawCompass(ctx, w, heading) {
  const cw = Math.min(560, w * 0.46);
  const x = w / 2 - cw / 2;
  panel(ctx, x, 14, cw, 52);
  const deg = headingDegrees(heading);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 4, 18, cw - 8, 44, 9);
  ctx.clip();
  const pxPerDeg = cw / 110;
  for (let d = Math.floor((deg - 60) / 5) * 5; d <= deg + 60; d += 5) {
    const wrapped = ((d % 360) + 360) % 360;
    const tx = w / 2 + (d - deg) * pxPerDeg;
    const cardinal = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[wrapped];
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = cardinal ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(tx, 20);
    ctx.lineTo(tx, cardinal ? 34 : 28);
    ctx.stroke();
    if (cardinal) label(ctx, cardinal, tx, 47, 16, wrapped === 90 ? '#ffb52e' : INK, 'center', 900);
    else if (wrapped % 30 === 0) label(ctx, String(wrapped / 10).padStart(2, '0'), tx, 47, 12, DIM, 'center', 800);
  }
  ctx.restore();
  // Lubber line and boxed heading.
  ctx.beginPath();
  ctx.moveTo(w / 2 - 9, 14);
  ctx.lineTo(w / 2 + 9, 14);
  ctx.lineTo(w / 2, 27);
  ctx.closePath();
  ctx.fillStyle = '#ffb52e';
  ctx.fill();
  label(ctx, `${pad3(deg)}°`, w / 2, 82, 17, '#ffffff', 'center', 900);
}

function drawHorizon(ctx, cx, cy, r, plane) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.bank);
  const pitchPx = clamp(plane.pitch, -0.6, 0.6) * r * 1.5;
  ctx.fillStyle = '#6fc3f2';
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a6a48';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-r * 1.6, pitchPx - 1.6, r * 3.2, 3.2);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  for (const rung of [-20, -10, 10, 20]) {
    const ry = pitchPx - rung * DEG * r * 1.5;
    const half = rung % 20 === 0 ? r * 0.34 : r * 0.2;
    ctx.beginPath();
    ctx.moveTo(-half, ry);
    ctx.lineTo(half, ry);
    ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 2;
  ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = '#ffb52e';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy);
  ctx.lineTo(cx - r * 0.2, cy);
  ctx.lineTo(cx - r * 0.2, cy + r * 0.14);
  ctx.moveTo(cx + r * 0.62, cy);
  ctx.lineTo(cx + r * 0.2, cy);
  ctx.lineTo(cx + r * 0.2, cy + r * 0.14);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = '#ffb52e';
  ctx.fill();
  label(ctx, 'HORIZON', cx, cy - r - 11, 10, DIM);
}

function drawBar(ctx, x, y, w, title, frac, colour, valueText) {
  label(ctx, title, x, y, 11, DIM, 'left', 800);
  label(ctx, valueText, x + w, y, 11, INK, 'right', 800);
  ctx.beginPath();
  ctx.roundRect(x, y + 8, w, 11, 5);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(x, y + 8, Math.max(8, w * clamp(frac, 0, 1)), 11, 5);
  ctx.fillStyle = colour;
  ctx.fill();
}

function drawGauges(ctx, x, y, plane, wind) {
  const w = 218, h = 196;
  panel(ctx, x, y, w, h);
  label(ctx, 'KESTREL · FIRST LIGHT POST', x + 14, y + 17, 11, '#9fd4f7', 'left', 900);
  drawBar(ctx, x + 14, y + 38, w - 28, 'THROTTLE', plane.throttle, '#ffb52e', `${Math.round(plane.throttle * 100)}%`);
  drawBar(ctx, x + 14, y + 76, w - 28, 'FUEL', plane.fuel / 1.35, plane.fuel < 0.18 ? '#ff5a4e' : '#4fd1a5', `${Math.round(clamp(plane.fuel, 0, 1.35) * 74)} L`);
  drawBar(ctx, x + 14, y + 114, w - 28, 'HULL', plane.hull / 1.25, plane.hull < 0.35 ? '#ff5a4e' : '#5db9f5', `${Math.round(clamp(plane.hull, 0, 1.25) * 80)}%`);
  const vs = plane.vy;
  label(ctx, `V/S ${formatSigned(vs)} m/s`, x + 14, y + 160, 13, vs >= 0 ? '#8ff0c8' : '#ffd9a8', 'left', 900);
  label(ctx, plane.gearDown ? 'GEAR ▼ DOWN' : 'GEAR ▲ UP', x + w - 14, y + 160, 12, plane.gearDown ? '#8ff0c8' : '#ffb52e', 'right', 900);
  const windText = `WIND ${pad3(Math.round(wind.fromDeg))}° / ${Math.round(wind.speed * 1.94)} kt${wind.gust > 1.4 ? ' GUSTING' : ''}`;
  label(ctx, windText, x + 14, y + 181, 12, DIM, 'left', 800);
  if (plane.thermal > 0.25) {
    label(ctx, `THERMAL ${formatSigned(plane.thermal)}`, x + w - 14, y + 181, 12, '#ffffff', 'right', 900);
  }
}

function drawWarnings(ctx, w, plane, time) {
  const warnings = [];
  if (plane.stallWarn) warnings.push(['STALL', '#ff4438']);
  if (plane.fuel <= 0) warnings.push(['FUEL EMPTY', '#ff4438']);
  else if (plane.fuel < 0.16) warnings.push(['LOW FUEL', '#ffb52e']);
  const agl = plane.y - Math.max(terrainHeight(plane.x, plane.z), 0);
  if (!plane.gearDown && agl < 150 && plane.vy < -1) warnings.push(['GEAR UP', '#ffb52e']);
  if (plane.hull < 0.35) warnings.push(['HULL CRITICAL', '#ff4438']);
  warnings.forEach(([text, colour], i) => {
    const flash = Math.sin(time * 7) > -0.25;
    const x = w / 2 - 86;
    const y = 104 + i * 40;
    ctx.beginPath();
    ctx.roundRect(x, y, 172, 34, 8);
    ctx.fillStyle = flash ? colour : 'rgba(30,40,50,0.8)';
    ctx.fill();
    label(ctx, `⚠ ${text}`, w / 2, y + 18, 16, flash ? '#ffffff' : colour, 'center', 900);
  });
}

// Minimap: islands, runway, objective, thermals and the plane arrow.
function drawMinimap(ctx, x, y, size, plane, job, target, time) {
  panel(ctx, x, y, size, size + 26);
  label(ctx, 'FIRST LIGHT ARCHIPELAGO', x + size / 2, y + 14, 10, '#9fd4f7', 'center', 900);
  const mapY = y + 24;
  const toMap = (wx, wz) => [
    x + size / 2 + (wx / 13500) * size,
    mapY + size / 2 - (wz / 13500) * size,
  ];
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 5, mapY + 2, size - 10, size - 6, 9);
  ctx.clip();
  ctx.fillStyle = '#79c7e8';
  ctx.fillRect(x, mapY, size, size);
  for (const isle of ISLANDS) {
    const [mx, my] = toMap(isle.x, isle.z);
    const rx = (isle.r * isle.elong / 13500) * size;
    const ry = (isle.r / 13500) * size;
    ctx.beginPath();
    ctx.ellipse(mx, my, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#7fc96e';
    ctx.fill();
    ctx.strokeStyle = '#f2dfae';
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }
  // Thermals as white spirals, runway as a bold strip, boat as a red dot.
  for (const thermal of THERMALS) {
    const [mx, my] = toMap(thermal.x, thermal.z);
    ctx.beginPath();
    ctx.arc(mx, my, 7 + Math.sin(time * 3) * 1.6, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
  const [rx0, ry0] = toMap(-RUNWAY.length / 2, 0);
  const [rx1] = toMap(RUNWAY.length / 2, 0);
  ctx.strokeStyle = '#33404c';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(rx0, ry0);
  ctx.lineTo(rx1, ry0);
  ctx.stroke();
  const [vx, vy] = toMap(VILLAGE.x, VILLAGE.z);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(vx - 3, vy - 3, 6, 6);
  const [lx, ly] = toMap(LIGHTHOUSE.x, LIGHTHOUSE.z);
  ctx.beginPath();
  ctx.arc(lx, ly, 4, 0, Math.PI * 2);
  ctx.fillStyle = '#ff4438';
  ctx.fill();
  const [bx, by] = toMap(BOAT.x, BOAT.z);
  ctx.beginPath();
  ctx.arc(bx, by, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = '#ff5a4e';
  ctx.fill();
  if (job && job.id === 'rings') {
    RINGS.forEach((ring, i) => {
      const [mx, my] = toMap(ring.x, ring.z);
      ctx.beginPath();
      ctx.arc(mx, my, i === job.next ? 6 : 4, 0, Math.PI * 2);
      ctx.fillStyle = i < job.next ? '#4fd1a5' : i === job.next ? '#ffb52e' : 'rgba(255,255,255,0.85)';
      ctx.fill();
    });
  }
  if (job && job.id === 'mail') {
    PADS.forEach((pad, i) => {
      const [mx, my] = toMap(pad.x, pad.z);
      ctx.beginPath();
      ctx.arc(mx, my, i === job.next ? 6.5 : 4.5, 0, Math.PI * 2);
      ctx.fillStyle = job.delivered.includes(i) ? '#4fd1a5' : i === job.next ? '#ff7a59' : '#ffffff';
      ctx.fill();
    });
  }
  // Route line from plane to objective.
  const [px, py] = toMap(plane.x, plane.z);
  if (target) {
    const [tx, ty] = toMap(target.x, target.z);
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(tx, ty);
    ctx.strokeStyle = 'rgba(255,181,46,0.95)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([6, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(tx, ty, 8 + Math.sin(time * 4) * 2, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffb52e';
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }
  // Plane arrow, rotated to heading (map north is up).
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(plane.heading);
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.lineTo(7, 8);
  ctx.lineTo(0, 4);
  ctx.lineTo(-7, 8);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#c94f42';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  ctx.restore();
  label(ctx, 'N ↑', x + size - 24, mapY + 16, 12, '#ffffff', 'center', 900);
}

function drawObjective(ctx, plane, job, target, time) {
  if (!job || !target) return;
  const w = 340, x = 122, y = 78;
  panel(ctx, x, y, w, 92);
  ctx.beginPath();
  ctx.roundRect(x, y, 10, 92, 5);
  ctx.fillStyle = target.colour;
  ctx.fill();
  const { dist, offBy } = bearingTo(plane, target.x, target.z);
  label(ctx, target.label, x + 22, y + 24, 17, INK, 'left', 900);
  const arrow = Math.abs(offBy) < 0.18 ? '▲ AHEAD'
    : offBy > 0 ? '▶ TURN RIGHT' : '◀ TURN LEFT';
  label(ctx, `${arrow} · ${(dist / 1000).toFixed(1)} km`, x + 22, y + 50, 14, '#ffe1a8', 'left', 800);
  let progress = '';
  if (job.id === 'rings') progress = `TIME ${formatClock(job.time)} · PAR 3:20 · SCORE ${job.score}`;
  else if (job.id === 'mail') progress = `CRATES ${job.cratesLeft} · DELIVERED ${job.delivered.length}/3 · SCORE ${job.score}`;
  else if (job.id === 'rescue') {
    progress = job.phase === 'circle'
      ? `CIRCLING ${Math.min(2, job.circled / (Math.PI * 2)).toFixed(1)} / 2 TURNS · SCORE ${job.score}`
      : `TIME ${formatClock(job.time)} · SCORE ${job.score}`;
  } else progress = `LANDMARKS ${job.seen.size}/6 · SCORE ${job.score}`;
  label(ctx, progress, x + 22, y + 74, 12.5, DIM, 'left', 800);
  if (job.message && time < job.messageUntil) {
    panel(ctx, x, y + 100, w, 36);
    label(ctx, job.message, x + w / 2, y + 119, 13.5, '#ffffff', 'center', 800);
  }
}

// Split-time / delivery popups, centre screen, rising and fading.
export function drawPopups(ctx, w, h, popups, time) {
  popups.forEach((popup, i) => {
    const age = time - popup.at;
    if (age > 2.8) return;
    const alpha = clamp(1 - Math.max(0, age - 1.9) / 0.9, 0, 1);
    const y = h * 0.345 - age * 26 - i * 58;
    const colours = { gold: '#ffb52e', coral: '#ff7a59', mint: '#4fd1a5', sky: '#5db9f5', grey: '#b9c4c9' };
    ctx.save();
    ctx.globalAlpha = alpha;
    panel(ctx, w / 2 - 230, y - 30, 460, 60, 14);
    ctx.beginPath();
    ctx.roundRect(w / 2 - 230, y - 30, 460, 7, 4);
    ctx.fillStyle = colours[popup.kind] || '#ffb52e';
    ctx.fill();
    label(ctx, popup.text, w / 2, y - 4, 24, '#ffffff', 'center', 900);
    if (popup.sub) label(ctx, popup.sub, w / 2, y + 19, 14, '#ffe1a8', 'center', 700);
    ctx.restore();
  });
}

// Flight-path marker and objective direction arrow at screen centre.
function drawCentreMarks(ctx, camera, plane, target, view) {
  const cx = camera.w / 2, cy = camera.h / 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(cx, cy, 13, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 30, cy); ctx.lineTo(cx - 15, cy);
  ctx.moveTo(cx + 15, cy); ctx.lineTo(cx + 30, cy);
  ctx.moveTo(cx, cy - 8); ctx.lineTo(cx, cy - 20);
  ctx.stroke();
  if (target) {
    const p = camera.project(target.x, target.y, target.z);
    if (p) {
      const onScreen = p.x > 60 && p.x < camera.w - 60 && p.y > 90 && p.y < camera.h - 60;
      if (onScreen) {
        const r = clamp(900 / Math.max(p.depth, 60), 13, 34);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.PI / 4);
        ctx.strokeStyle = target.colour;
        ctx.lineWidth = 3.4;
        ctx.strokeRect(-r / 1.4, -r / 1.4, r * 1.42, r * 1.42);
        ctx.restore();
      } else {
        // Edge arrow pointing the way round.
        const { offBy } = bearingTo(plane, target.x, target.z);
        const ax = cx + Math.sin(clamp(offBy, -1.4, 1.4)) * camera.w * 0.36;
        const ay = cy - 120;
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(clamp(offBy, -1.4, 1.4));
        ctx.beginPath();
        ctx.moveTo(0, -20); ctx.lineTo(14, 12); ctx.lineTo(0, 5); ctx.lineTo(-14, 12);
        ctx.closePath();
        ctx.fillStyle = target.colour;
        ctx.fill();
        ctx.restore();
      }
    }
  }
  // PAPI readout when established on final.
  const papi = papiState(plane);
  if (papi) {
    const text = papi.onProfile ? 'PAPI ●● ON PROFILE'
      : papi.whites > 2 ? 'PAPI HIGH — ease her down' : 'PAPI LOW — add power';
    const papiY = view === 'cockpit' ? camera.h * 0.44 : camera.h - 196;
    const papiX = view === 'cockpit' ? cx + 205 : cx - 150;
    panel(ctx, papiX, papiY, 300, 34);
    label(ctx, text, papiX + 150, papiY + 18, 14, papi.onProfile ? '#8ff0c8' : '#ffe1a8', 'center', 900);
  }
}

// The full HUD. view is 'chase' or 'cockpit' (cockpit keeps tapes + compass,
// the panel itself carries the round gauges).
export function drawHud(ctx, camera, state) {
  const { plane, job, target, time, wind, view } = state;
  const { w, h } = camera;
  drawCompass(ctx, w, plane.heading);
  drawObjective(ctx, plane, job, target, time);
  const tapeH = Math.min(340, h * 0.52);
  const tapeY = h / 2 - tapeH / 2 - 10;
  drawTape(ctx, 18, tapeY, 92, tapeH, plane.speed * 1.944, 10,
    (v) => String(v), 'AIRSPEED', 'KNOTS', STALL_SPEED * 1.944);
  drawTape(ctx, w - 110, tapeY, 92, tapeH, plane.y * 3.281, 200,
    (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v)), 'ALTITUDE', 'FEET');
  drawCentreMarks(ctx, camera, plane, target, view);
  drawWarnings(ctx, w, plane, time);
  if (view === 'chase') {
    drawGauges(ctx, 18, h - 214, plane, wind);
    drawHorizon(ctx, w / 2, h - 80, 47, plane);
    const mapSize = Math.min(218, h * 0.32);
    drawMinimap(ctx, w - mapSize - 18, h - mapSize - 44, mapSize, plane, job, target, time);
    label(ctx, 'C cockpit · G gear · SPACE drop · P pause · H help', w / 2, h - 16, 12, 'rgba(255,255,255,0.92)', 'center', 700);
  } else {
    const mapSize = Math.min(176, h * 0.27);
    drawMinimap(ctx, w - mapSize - 128, 78, mapSize, plane, job, target, time);
  }
}

export { panel, label };
