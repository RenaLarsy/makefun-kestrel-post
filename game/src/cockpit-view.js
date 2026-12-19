// cockpit-view.js — sitting in the Kestrel: a riveted instrument panel with
// round steam gauges, a moving yoke and throttle quadrant, warning lamps and
// the glareshield, drawn over the 3D nose/prop/wing the renderer already
// shows from the pilot's eyes. Gauges are lit warm, like dawn on brass.

import { clamp, wrapHeading, DEG } from './math3d.js';
import { altitudeFeet, speedKnots } from './flight-model.js';
import { drawHorizon } from './hud-instruments.js';

const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';

function gaugeFace(ctx, cx, cy, r, label) {
  const grad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.15, cx, cy, r);
  grad.addColorStop(0, '#2c3444');
  grad.addColorStop(1, '#12161f');
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#c8a468';
  ctx.lineWidth = Math.max(2, r * 0.055);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,220,170,0.25)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.9, Math.PI * 1.05, Math.PI * 1.75);
  ctx.stroke();
  ctx.font = `800 ${r * 0.3}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd98a';
  if (label) ctx.fillText(label, cx, cy + r * 1.3);
}

function needle(ctx, cx, cy, r, angleDeg, col = '#ffb02e', width = 4) {
  const a = (angleDeg - 90) * DEG;
  ctx.strokeStyle = col;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(a) * r * 0.18, cy - Math.sin(a) * r * 0.18);
  ctx.lineTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8);
  ctx.stroke();
  ctx.fillStyle = '#e8dcc0';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.1, 0, Math.PI * 2);
  ctx.fill();
}

function tickRing(ctx, cx, cy, r, from, to, step, labelEvery, format) {
  ctx.font = `700 ${r * 0.3}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let v = from; v <= to; v += step) {
    const a = (-225 + ((v - from) / (to - from)) * 270 - 90) * DEG;
    const major = Math.round(v / step) % labelEvery === 0;
    ctx.strokeStyle = 'rgba(253,243,221,0.9)';
    ctx.lineWidth = major ? 2.6 : 1.4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.82, cy + Math.sin(a) * r * 0.82);
    ctx.lineTo(cx + Math.cos(a) * r * 0.94, cy + Math.sin(a) * r * 0.94);
    ctx.stroke();
    if (major) {
      ctx.fillStyle = '#fdf3dd';
      ctx.fillText(format(v), cx + Math.cos(a) * r * 0.64, cy + Math.sin(a) * r * 0.64);
    }
  }
}
const dialAngle = (v, from, to) => -225 + (clamp(v, from, to) - from) / (to - from) * 270;

export function drawCockpit(ctx, width, height, game) {
  const { plane, time, controls } = game;
  const s = height / 720;
  const panelTop = height * 0.615;

  // Window pillars framing the view.
  ctx.fillStyle = 'rgba(38,30,26,0.92)';
  for (const side of [0, 1]) {
    const x = side ? width - 30 * s : 0;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + (side ? -1 : 1) * 18 * s, 0);
    ctx.lineTo(x + (side ? -1 : 1) * 36 * s, panelTop + 30 * s);
    ctx.lineTo(x, panelTop + 30 * s);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#26231f';
  ctx.fillRect(0, panelTop + 14 * s, width, height - panelTop);
  // Glareshield lip.
  const shield = ctx.createLinearGradient(0, panelTop - 26 * s, 0, panelTop + 34 * s);
  shield.addColorStop(0, '#4a3a30');
  shield.addColorStop(0.45, '#2e2620');
  shield.addColorStop(1, '#1c1713');
  ctx.fillStyle = shield;
  ctx.beginPath();
  ctx.moveTo(0, panelTop + 16 * s);
  ctx.quadraticCurveTo(width / 2, panelTop - 34 * s, width, panelTop + 16 * s);
  ctx.lineTo(width, panelTop + 44 * s);
  ctx.quadraticCurveTo(width / 2, panelTop - 2 * s, 0, panelTop + 44 * s);
  ctx.closePath();
  ctx.fill();

  // Main panel with a worn leather-and-metal gradient and rivets.
  const panelGrad = ctx.createLinearGradient(0, panelTop, 0, height);
  panelGrad.addColorStop(0, '#33302e');
  panelGrad.addColorStop(0.5, '#26231f');
  panelGrad.addColorStop(1, '#17140f');
  ctx.fillStyle = panelGrad;
  ctx.fillRect(0, panelTop + 30 * s, width, height - panelTop);
  ctx.fillStyle = 'rgba(220,190,150,0.5)';
  for (let x = 34 * s; x < width; x += 86 * s) {
    for (const y of [panelTop + 52 * s, height - 22 * s]) {
      ctx.beginPath();
      ctx.arc(x, y, 3.2 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const cy = panelTop + 130 * s;
  const R = 66 * s;
  // Airspeed indicator with the stall arc painted red.
  const asiX = width * 0.155;
  gaugeFace(ctx, asiX, cy, R, 'KNOTS');
  ctx.strokeStyle = 'rgba(255,64,48,0.85)';
  ctx.lineWidth = 7 * s;
  ctx.beginPath();
  ctx.arc(asiX, cy, R * 0.88, (dialAngle(0, 0, 160) - 90) * DEG, (dialAngle(41, 0, 160) - 90) * DEG);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(94,224,138,0.8)';
  ctx.beginPath();
  ctx.arc(asiX, cy, R * 0.88, (dialAngle(58, 0, 160) - 90) * DEG, (dialAngle(128, 0, 160) - 90) * DEG);
  ctx.stroke();
  tickRing(ctx, asiX, cy, R, 0, 160, 20, 2, (v) => String(v));
  needle(ctx, asiX, cy, R, dialAngle(speedKnots(plane), 0, 160));

  // Artificial horizon in the middle, where it belongs.
  drawHorizon(ctx, width * 0.335, cy, R * 0.98, plane.pitch, plane.roll);

  // Altimeter: long needle hundreds, short needle thousands, drum window.
  const altX = width * 0.515;
  gaugeFace(ctx, altX, cy, R, 'ALTITUDE FT');
  tickRing(ctx, altX, cy, R, 0, 9, 1, 1, (v) => String(v));
  const feet = altitudeFeet(plane);
  needle(ctx, altX, cy, R, (feet % 1000) / 1000 * 360, '#7fe3e0', 4.5 * s);
  needle(ctx, altX, cy, R * 0.62, (feet % 10000) / 10000 * 360, '#fdf3dd', 6 * s);
  ctx.beginPath();
  ctx.roundRect(altX - 44 * s, cy + R * 0.3, 88 * s, 30 * s, 5);
  ctx.fillStyle = 'rgba(8,12,24,0.9)';
  ctx.fill();
  ctx.font = `800 ${21 * s}px ${FONT}`;
  ctx.fillStyle = '#7fe3e0';
  ctx.fillText(`${feet}`, altX, cy + R * 0.3 + 16 * s);

  // Compass card that rotates under the lubber line.
  const compX = width * 0.685;
  gaugeFace(ctx, compX, cy, R, `HDG ${String(Math.round(wrapHeading(plane.heading))).padStart(3, '0')}°`);
  ctx.save();
  ctx.translate(compX, cy);
  ctx.rotate(-plane.heading * DEG);
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let d = 0; d < 360; d += 15) {
    const a = (d - 90) * DEG;
    ctx.strokeStyle = 'rgba(253,243,221,0.85)';
    ctx.lineWidth = d % 45 === 0 ? 2.6 : 1.3;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * R * 0.8, Math.sin(a) * R * 0.8);
    ctx.lineTo(Math.cos(a) * R * 0.93, Math.sin(a) * R * 0.93);
    ctx.stroke();
    if (names[d]) {
      ctx.save();
      ctx.translate(Math.cos(a) * R * 0.6, Math.sin(a) * R * 0.6);
      ctx.rotate(-a - Math.PI / 2 + plane.heading * DEG);
      ctx.font = `800 ${d % 90 === 0 ? R * 0.34 : R * 0.24}px ${FONT}`;
      ctx.fillStyle = d === 0 ? '#ffb02e' : '#fdf3dd';
      ctx.fillText(names[d], 0, 0);
      ctx.restore();
    }
  }
  ctx.restore();
  ctx.fillStyle = '#ffb02e';
  ctx.beginPath();
  ctx.moveTo(compX - 9 * s, cy - R - 4 * s);
  ctx.lineTo(compX + 9 * s, cy - R - 4 * s);
  ctx.lineTo(compX, cy - R + 12 * s);
  ctx.closePath();
  ctx.fill();

  // Engine cluster: RPM from throttle, fuel and hull as small gauges.
  const engX = width * 0.83;
  gaugeFace(ctx, engX, cy - 34 * s, R * 0.72, '');
  tickRing(ctx, engX, cy - 34 * s, R * 0.72, 0, 28, 4, 2, (v) => String(v));
  const rpm = plane.fuel > 0 ? 5 + plane.throttle * 21 + Math.sin(time * 31) * 0.3 : Math.max(0, plane.speed * 0.05);
  needle(ctx, engX, cy - 34 * s, R * 0.72, dialAngle(rpm, 0, 28), '#ffb02e', 4 * s);
  ctx.font = `800 ${15 * s}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd98a';
  ctx.fillText('RPM ×100', engX, cy + 34 * s);
  const smallGauge = (x, y, r, label, frac, col) => {
    gaugeFace(ctx, x, y, r, label);
    tickRing(ctx, x, y, r, 0, 4, 1, 4, (v) => ['E', '', '½', '', 'F'][v]);
    needle(ctx, x, y, r, dialAngle(frac, 0, 1), col, 3.4 * s);
  };
  smallGauge(engX - 54 * s, cy + 76 * s, R * 0.5, 'FUEL', plane.fuel / 100, plane.fuel < 18 ? '#ff5040' : '#5ee08a');
  smallGauge(engX + 54 * s, cy + 76 * s, R * 0.5, 'HULL', plane.hull / 100, plane.hull < 45 ? '#ff5040' : '#7fe3e0');

  // Warning lamps row above the gauges.
  const lamps = [
    { label: 'STALL', on: plane.stalled && Math.sin(time * 9) > -0.3, col: '#ff4030' },
    { label: 'GEAR', on: plane.gearDown, col: '#5ee08a' },
    { label: 'FUEL', on: plane.fuel < 18, col: '#ffb02e' },
    { label: 'MAIL', on: game.mission.id === 'mail' && game.mission.cratesAboard > 0, col: '#7fe3e0' },
  ];
  let lampX = width * 0.305;
  for (const lamp of lamps) {
    ctx.beginPath();
    ctx.roundRect(lampX, panelTop + 33 * s, 92 * s, 28 * s, 6);
    ctx.fillStyle = lamp.on ? lamp.col : 'rgba(255,255,255,0.08)';
    ctx.fill();
    ctx.font = `800 ${17 * s}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = lamp.on ? '#1a1208' : 'rgba(253,243,221,0.45)';
    ctx.fillText(lamp.label, lampX + 46 * s, panelTop + 48 * s);
    lampX += 104 * s;
  }
  // Brass placard.
  ctx.beginPath();
  ctx.roundRect(44 * s, panelTop + 33 * s, 218 * s, 28 * s, 5);
  ctx.fillStyle = '#8a6f3f';
  ctx.fill();
  ctx.font = `800 ${17 * s}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#241a0c';
  ctx.fillText('KESTREL POST · No. 7', 44 * s + 109 * s, panelTop + 48 * s);

  // Yoke that rolls and pushes/pulls with the stick, bottom centre-left.
  const yokeX = width * 0.335 + (controls.roll || 0) * 26 * s;
  const yokeY = height - 38 * s + (controls.pitch || 0) * 16 * s;
  ctx.save();
  ctx.translate(yokeX, yokeY);
  ctx.rotate((controls.roll || 0) * 0.5);
  ctx.strokeStyle = '#1c1c20';
  ctx.lineWidth = 15 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-78 * s, -30 * s);
  ctx.quadraticCurveTo(0, 22 * s, 78 * s, -30 * s);
  ctx.stroke();
  ctx.strokeStyle = '#3a3f45';
  ctx.lineWidth = 6 * s;
  ctx.beginPath();
  ctx.moveTo(-78 * s, -34 * s);
  ctx.quadraticCurveTo(0, 18 * s, 78 * s, -34 * s);
  ctx.stroke();
  ctx.fillStyle = '#c8402e';
  ctx.beginPath();
  ctx.arc(0, 8 * s, 17 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = `800 ${15 * s}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fdf3dd';
  ctx.fillText('K', 0, 9 * s);
  ctx.restore();
  // Column.
  ctx.fillStyle = '#24262a';
  ctx.fillRect(yokeX - 10 * s, yokeY + 6 * s, 20 * s, height - yokeY);

  // Throttle quadrant bottom-right: lever travels with the throttle.
  const quadX = width * 0.945, quadY = height - 128 * s;
  ctx.beginPath();
  ctx.roundRect(quadX - 58 * s, quadY - 14 * s, 116 * s, 104 * s, 10);
  ctx.fillStyle = 'rgba(16,14,12,0.85)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(200,164,104,0.6)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(253,243,221,0.35)';
  ctx.lineWidth = 5 * s;
  ctx.beginPath();
  ctx.moveTo(quadX - 30 * s, quadY + 66 * s);
  ctx.lineTo(quadX + 30 * s, quadY + 6 * s);
  ctx.stroke();
  const leverX = quadX - 30 * s + plane.throttle * 60 * s;
  const leverY = quadY + 66 * s - plane.throttle * 60 * s;
  ctx.strokeStyle = '#c8a468';
  ctx.lineWidth = 7 * s;
  ctx.beginPath();
  ctx.moveTo(leverX, leverY + 26 * s);
  ctx.lineTo(leverX, leverY);
  ctx.stroke();
  ctx.fillStyle = '#c8402e';
  ctx.beginPath();
  ctx.arc(leverX, leverY - 6 * s, 15 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = `800 ${16 * s}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd98a';
  ctx.font = `800 ${14.5 * s}px ${FONT}`;
  ctx.fillText(`THR ${Math.round(plane.throttle * 100)}%`, quadX, quadY + 84 * s);
}
