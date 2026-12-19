// EMBERLINE instruments: lit tapes, compass strip, horizon, gauges and a
// minimap in chase view; round steam gauges, a moving yoke and a throttle
// quadrant in the cockpit. Altitude, speed and heading are always on screen.

import { headingDeg, agl } from './flight.js';
import { RINGS, GATES, PADS, VOLCANO, RUNWAY, VILLAGE, LAVA_PATH } from './world.js';

const FONT = 'system-ui, sans-serif';
const panel = (ctx, x, y, w, h, a = 0.52) => {
  ctx.fillStyle = `rgba(8,10,24,${a})`;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(255,170,90,0.35)'; ctx.lineWidth = 1; ctx.stroke();
};
const text = (ctx, s, x, y, size, colour = '#f4ead8', align = 'left', weight = 600) => {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.fillText(s, x, y);
};

function tape(ctx, x, y, h, value, step, label, colour) {
  panel(ctx, x, y, 74, h);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, 74, h, 10); ctx.clip();
  const pxPer = h / (step * 6);
  const base = Math.floor(value / step) * step;
  for (let v = base - step * 4; v <= base + step * 4; v += step) {
    if (v < 0) continue;
    const ty = y + h / 2 - (v - value) * pxPer;
    ctx.strokeStyle = 'rgba(240,230,210,0.55)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x + 8, ty); ctx.lineTo(x + 26, ty); ctx.stroke();
    text(ctx, String(Math.round(v)), x + 66, ty + 5, 14, '#e9dfc9', 'right', 500);
  }
  ctx.restore();
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.roundRect(x + 4, y + h / 2 - 16, 66, 32, 6); ctx.fill();
  text(ctx, String(Math.round(value)), x + 37, y + h / 2 + 8, 21, '#14101e', 'center', 800);
  text(ctx, label, x + 37, y - 8, 12, '#ffb877', 'center', 700);
}

function compass(ctx, W, p) {
  const w = 380, x = W / 2 - w / 2, y = 18;
  panel(ctx, x, y, w, 44);
  const hdg = headingDeg(p);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, 44, 10); ctx.clip();
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -60; d <= 60; d += 15) {
    const deg = ((Math.round(hdg / 15) * 15 + d) % 360 + 360) % 360;
    const tx = W / 2 + (d - (hdg % 15)) * 3.1;
    ctx.strokeStyle = 'rgba(240,230,210,0.6)';
    ctx.beginPath(); ctx.moveTo(tx, y + 30); ctx.lineTo(tx, y + 40); ctx.stroke();
    text(ctx, names[deg] ?? (deg % 30 === 0 ? String(deg / 10) : ''), tx, y + 24, names[deg] ? 16 : 12,
      names[deg] ? '#ffd9a0' : '#cbbfa8', 'center', 700);
  }
  ctx.restore();
  ctx.fillStyle = '#ff8c3a';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 8, y + 44); ctx.lineTo(W / 2 + 8, y + 44); ctx.lineTo(W / 2, y + 54);
  ctx.closePath(); ctx.fill();
  text(ctx, `${String(Math.round(hdg)).padStart(3, '0')}°`, W / 2, y + 78, 17, '#ffe9c4', 'center', 800);
}

function horizon(ctx, cx, cy, r, p) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.clip();
  ctx.translate(cx, cy); ctx.rotate(-p.bank);
  const pitchPx = Math.sin(p.pitch) * r * 1.7;
  ctx.fillStyle = '#274b7a'; ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#6e3b1e'; ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#f4ead8'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,170,90,0.7)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke();
  ctx.strokeStyle = '#ffd9a0'; ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.18, cy); ctx.lineTo(cx, cy + 7);
  ctx.lineTo(cx + r * 0.18, cy); ctx.lineTo(cx + r * 0.62, cy);
  ctx.stroke();
}

function gauge(ctx, x, y, w, label, frac, colour, valueText) {
  text(ctx, label, x, y - 5, 11.5, '#ffb877', 'left', 700);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.roundRect(x, y, w, 11, 5); ctx.fill();
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.roundRect(x, y, Math.max(4, w * Math.max(0, Math.min(1, frac))), 11, 5); ctx.fill();
  text(ctx, valueText, x + w + 8, y + 10, 13, '#f4ead8', 'left', 700);
}

function minimap(ctx, W, H, p, state) {
  const s = 168, x = W - s - 20, y = H - s - 20;
  panel(ctx, x, y, s, s, 0.6);
  const mx = (wx) => x + s / 2 + wx / 5200 * s;
  const mz = (wz) => y + s / 2 + wz / 5200 * s;
  ctx.strokeStyle = 'rgba(255,110,40,0.9)'; ctx.lineWidth = 3;
  ctx.beginPath();
  LAVA_PATH.forEach(([lx, lz], i) => i === 0 ? ctx.moveTo(mx(lx), mz(lz)) : ctx.lineTo(mx(lx), mz(lz)));
  ctx.stroke();
  ctx.fillStyle = '#ff6a28';
  ctx.beginPath(); ctx.arc(mx(VOLCANO.x), mz(VOLCANO.z), 7, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffd98a';
  ctx.fillRect(mx(VILLAGE.x) - 4, mz(VILLAGE.z) - 4, 8, 8);
  ctx.strokeStyle = '#cfd4e6'; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.moveTo(mx(-520), mz(RUNWAY.z)); ctx.lineTo(mx(520), mz(RUNWAY.z)); ctx.stroke();
  const targets = state.sortie === 0 ? RINGS : state.sortie === 2 ? GATES : state.sortie === 1 ? PADS : [];
  targets.forEach((t, i) => {
    ctx.fillStyle = i === state.targetIndex ? '#ffd9a0' : i < state.targetIndex ? '#7a6a55' : '#ffab5e';
    ctx.beginPath(); ctx.arc(mx(t.x), mz(t.z), i === state.targetIndex ? 5.5 : 3.5, 0, 7); ctx.fill();
  });
  // Own ship: an arrow along heading.
  const a = p.heading;
  ctx.save();
  ctx.translate(mx(p.x), mz(p.z)); ctx.rotate(a);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -9); ctx.lineTo(5.5, 7); ctx.lineTo(0, 3.5); ctx.lineTo(-5.5, 7);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  text(ctx, 'N', x + 12, y + 18, 11, '#cbbfa8', 'left', 700);
}

export function drawHud(ctx, W, H, p, state) {
  compass(ctx, W, p);
  tape(ctx, 22, H / 2 - 130, 260, p.speed * 1.944, 10, 'SPEED kt', '#ffb877');
  tape(ctx, W - 96, H / 2 - 130, 260, Math.max(0, p.y * 3.281), 200, 'ALT ft', '#9fd8ff');
  horizon(ctx, 128, H - 108, 62, p);
  text(ctx, `AGL ${Math.max(0, Math.round(agl(p)))} m`, 128, H - 30, 14, '#ffe9c4', 'center', 700);
  text(ctx, `${p.vy >= 0 ? '+' : ''}${p.vy.toFixed(1)} m/s`, 128, H - 12, 12.5, '#cbbfa8', 'center', 600);

  const gx = 216, gy = H - 148;
  panel(ctx, gx - 14, gy - 34, 252, 138);
  gauge(ctx, gx, gy, 168, 'THROTTLE', p.throttle, '#ff8c3a', `${Math.round(p.throttle * 100)}%`);
  gauge(ctx, gx, gy + 36, 168, 'FUEL', p.fuel / state.refit.fuel, p.fuel < 18 ? '#ff5040' : '#ffd98a', `${Math.round(p.fuel)}`);
  gauge(ctx, gx, gy + 72, 168, 'HULL', p.hull / state.refit.hull, p.hull < 35 ? '#ff5040' : '#7dffb0', `${Math.round(p.hull)}`);
  text(ctx, `GEAR ${p.gear ? 'DOWN ▽' : 'UP △'}   FLAPS ${p.flaps ? 'OUT' : 'IN'}`,
    gx, gy + 106, 13, p.gear ? '#7dffb0' : '#ffb877', 'left', 700);

  minimap(ctx, W, H, p, state);

  // Objective banner + score/time, top-left.
  panel(ctx, 20, 18, 330, 86);
  text(ctx, state.sortieName.toUpperCase(), 36, 44, 15, '#ffd9a0', 'left', 800);
  text(ctx, state.objective, 36, 68, 14.5, '#f4ead8', 'left', 600);
  text(ctx, `SCORE ${state.score}    ${formatTime(state.elapsed)}`, 36, 92, 14, '#cbbfa8', 'left', 700);

  // Warnings, centre-screen where they cannot be missed.
  const warn = p.stalled ? '⚠ STALL — nose down, add power'
    : p.fuel <= 0 ? '⚠ FLAMEOUT — glide for the strip'
    : p.fuel < 14 ? '⚠ LOW FUEL'
    : p.thermal > 2.5 ? '▲ LAVA THERMAL — free lift'
    : Math.abs(p.gust) > 3.4 ? '≋ ASH GUSTS'
    : null;
  if (warn) {
    const blink = p.stalled || p.fuel <= 0 ? (Math.sin(state.t * 9) > -0.3) : true;
    if (blink) text(ctx, warn, W / 2, H * 0.24, 21, p.thermal > 2.5 && !p.stalled ? '#7dffb0' : '#ffcf5e', 'center', 800);
  }
  if (state.toast && state.t - state.toast.at < 3.2) {
    const a = Math.min(1, (3.2 - (state.t - state.toast.at)) / 0.6);
    ctx.globalAlpha = a;
    panel(ctx, W / 2 - 230, H * 0.30, 460, 46, 0.66);
    text(ctx, state.toast.text, W / 2, H * 0.30 + 30, 17, '#ffe9c4', 'center', 700);
    ctx.globalAlpha = 1;
  }
  text(ctx, '↑↓ pitch · ←→ bank · R/F throttle · SPACE pod · G gear · C camera',
    W / 2, H - 12, 12.5, 'rgba(230,218,196,0.75)', 'center', 500);
}

export function formatTime(s) {
  const m = Math.floor(s / 60), ss = Math.floor(s % 60);
  return `${m}:${String(ss).padStart(2, '0')}`;
}

// Cockpit: glareshield, round gauges with needles, a yoke that moves with
// your inputs and a throttle quadrant. The world stays visible above it.
export function drawCockpit(ctx, W, H, p, state) {
  const top = H * 0.66;
  ctx.fillStyle = '#17131f';
  ctx.beginPath();
  ctx.moveTo(0, H); ctx.lineTo(0, top + 46);
  ctx.quadraticCurveTo(W * 0.5, top - 58, W, top + 46);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,170,90,0.45)'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, top + 46);
  ctx.quadraticCurveTo(W * 0.5, top - 58, W, top + 46);
  ctx.stroke();
  // Windshield posts.
  ctx.strokeStyle = 'rgba(20,16,30,0.92)'; ctx.lineWidth = 17;
  ctx.beginPath(); ctx.moveTo(W * 0.06, 0); ctx.lineTo(W * 0.16, top + 30); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W * 0.94, 0); ctx.lineTo(W * 0.84, top + 30); ctx.stroke();

  const dial = (cx, cy, r, label, value, min, max, unit = '', colour = '#ffd9a0') => {
    ctx.fillStyle = '#0c0a16';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,190,120,0.65)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke();
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5;
      ctx.strokeStyle = 'rgba(240,230,210,0.7)'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - 9), cy + Math.sin(a) * (r - 9));
      ctx.lineTo(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3));
      ctx.stroke();
    }
    const frac = Math.max(0, Math.min(1, (value - min) / (max - min)));
    const a = Math.PI * 0.75 + frac * Math.PI * 1.5;
    ctx.strokeStyle = colour; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * (r - 13), cy + Math.sin(a) * (r - 13)); ctx.stroke();
    ctx.fillStyle = '#f4ead8';
    ctx.beginPath(); ctx.arc(cx, cy, 4.5, 0, 7); ctx.fill();
    text(ctx, label, cx, cy + r * 0.52, 11, '#ffb877', 'center', 700);
    text(ctx, `${Math.round(value)}${unit}`, cx, cy + r * 0.52 + 17, 14, '#ffe9c4', 'center', 800);
  };

  const cy = top + 118, r = 56;
  dial(W * 0.30, cy, r, 'AIRSPEED kt', p.speed * 1.944, 0, 220);
  horizon(ctx, W * 0.50, cy, r + 4, p);
  dial(W * 0.70, cy, r, 'ALTITUDE ft', Math.max(0, p.y * 3.281), 0, 6000, '', '#9fd8ff');
  dial(W * 0.155, cy + 6, 42, 'FUEL', p.fuel, 0, state.refit.fuel, '', '#ffd98a');
  dial(W * 0.845, cy + 6, 42, 'HULL', p.hull, 0, state.refit.hull, '', '#7dffb0');

  // Yoke: tilts with bank input, pushes with pitch.
  const yx = W * 0.5, yy = H - 66 + state.input.pitch * -14;
  ctx.save();
  ctx.translate(yx, yy); ctx.rotate(p.bank * 0.85);
  ctx.strokeStyle = '#2c2438'; ctx.lineWidth = 15; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-86, -8); ctx.quadraticCurveTo(0, 34, 86, -8); ctx.stroke();
  ctx.strokeStyle = '#453a58'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(-86, -11); ctx.quadraticCurveTo(0, 30, 86, -11); ctx.stroke();
  ctx.fillStyle = '#ff8c3a';
  ctx.beginPath(); ctx.arc(0, 12, 9, 0, 7); ctx.fill();
  ctx.restore();

  // Throttle quadrant.
  const qx = W * 0.925, qy = H - 128;
  panel(ctx, qx - 26, qy - 16, 52, 118, 0.75);
  ctx.strokeStyle = 'rgba(240,230,210,0.5)'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(qx, qy); ctx.lineTo(qx, qy + 86); ctx.stroke();
  const leverY = qy + 86 - p.throttle * 86;
  ctx.fillStyle = '#ff8c3a';
  ctx.beginPath(); ctx.roundRect(qx - 17, leverY - 9, 34, 18, 7); ctx.fill();
  text(ctx, 'THR', qx, qy - 24, 11, '#ffb877', 'center', 700);

  compass(ctx, W, p);
  panel(ctx, 20, 18, 330, 86);
  text(ctx, state.sortieName.toUpperCase(), 36, 44, 15, '#ffd9a0', 'left', 800);
  text(ctx, state.objective, 36, 68, 14.5, '#f4ead8', 'left', 600);
  text(ctx, `SCORE ${state.score}    ${formatTime(state.elapsed)}`, 36, 92, 14, '#cbbfa8', 'left', 700);
  if (p.stalled) text(ctx, '⚠ STALL', W / 2, H * 0.22, 24, '#ffcf5e', 'center', 800);
  if (state.toast && state.t - state.toast.at < 3.2) {
    panel(ctx, W / 2 - 230, H * 0.585, 460, 46, 0.66);
    text(ctx, state.toast.text, W / 2, H * 0.585 + 30, 17, '#ffe9c4', 'center', 700);
  }
}
