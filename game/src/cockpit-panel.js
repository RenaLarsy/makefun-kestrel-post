// cockpit-panel.js — inside Kestrel: glareshield, round steam gauges with
// needles, a moving yoke, throttle quadrant, compass ball and warning
// lamps. Instruments that look flown, not drawn: bezels, glass glints,
// painted arcs and a mail sack on the right seat.

import { clamp, lerp, headingDegrees, pad3, DEG } from './math-camera.js';
import { STALL_SPEED } from './flight-model.js';

function roundGauge(ctx, cx, cy, r, title, value, min, max, ticks, format, zones = []) {
  // Bezel and face.
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#20262e';
  ctx.fill();
  ctx.strokeStyle = '#8fa3b0';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 5, 0, Math.PI * 2);
  ctx.fillStyle = '#f7f2e2';
  ctx.fill();
  const angleFor = (v) => (135 + 270 * clamp((v - min) / (max - min), 0, 1)) * DEG;
  // Coloured arcs (green band, red line).
  for (const zone of zones) {
    ctx.beginPath();
    ctx.arc(cx, cy, r - 13, angleFor(zone.from), angleFor(zone.to));
    ctx.strokeStyle = zone.colour;
    ctx.lineWidth = 6;
    ctx.stroke();
  }
  ctx.fillStyle = '#26303a';
  ctx.strokeStyle = '#26303a';
  for (const tick of ticks) {
    const a = angleFor(tick);
    const inner = r - 18, outer = r - 9;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
    ctx.stroke();
    ctx.font = `800 ${Math.max(10, r * 0.24)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(format(tick), cx + Math.cos(a) * (r - 30), cy + Math.sin(a) * (r - 30));
  }
  // Needle.
  const a = angleFor(value);
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(a) * r * 0.18, cy - Math.sin(a) * r * 0.18);
  ctx.lineTo(cx + Math.cos(a) * (r - 16), cy + Math.sin(a) * (r - 16));
  ctx.strokeStyle = '#c94f42';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.arc(cx, cy, 6, 0, Math.PI * 2);
  ctx.fillStyle = '#26303a';
  ctx.fill();
  ctx.font = `800 ${Math.max(9, r * 0.2)}px system-ui, sans-serif`;
  ctx.fillStyle = '#5a4632';
  ctx.fillText(title, cx, cy + r * 0.52);
  // Glass glint.
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.36, cy - r * 0.42, r * 0.34, r * 0.16, -0.6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  ctx.fill();
}

function horizonGauge(ctx, cx, cy, r, plane) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#20262e';
  ctx.fill();
  ctx.strokeStyle = '#8fa3b0';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 5, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.bank);
  const pitchPx = clamp(plane.pitch, -0.6, 0.6) * r * 1.4;
  ctx.fillStyle = '#5fb2ef';
  ctx.fillRect(-r * 1.5, -r * 1.5 + pitchPx, r * 3, r * 1.5);
  ctx.fillStyle = '#8a6a48';
  ctx.fillRect(-r * 1.5, pitchPx, r * 3, r * 1.5);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-r * 1.5, pitchPx - 1.5, r * 3, 3);
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2;
  for (const rung of [-20, -10, 10, 20]) {
    const ry = pitchPx - rung * DEG * r * 1.4;
    ctx.beginPath();
    ctx.moveTo(-r * 0.3, ry);
    ctx.lineTo(r * 0.3, ry);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = '#ffb52e';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.6, cy);
  ctx.lineTo(cx - r * 0.18, cy);
  ctx.moveTo(cx + r * 0.6, cy);
  ctx.lineTo(cx + r * 0.18, cy);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, Math.PI * 2);
  ctx.fillStyle = '#ffb52e';
  ctx.fill();
  ctx.font = `800 ${Math.max(9, r * 0.2)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('ATTITUDE', cx, cy + r + 13);
}


// Heading indicator: the card rotates under a fixed lubber line, so the
// current heading always sits at the top like a real directional gyro.
function headingGauge(ctx, cx, cy, r, plane) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#20262e';
  ctx.fill();
  ctx.strokeStyle = '#8fa3b0';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 5, 0, Math.PI * 2);
  ctx.fillStyle = '#f7f2e2';
  ctx.fill();
  const heading = headingDegrees(plane.heading);
  ctx.fillStyle = '#26303a';
  ctx.strokeStyle = '#26303a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let d = 0; d < 360; d += 30) {
    const a = ((d - heading - 90) * Math.PI) / 180;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 16), cy + Math.sin(a) * (r - 16));
    ctx.lineTo(cx + Math.cos(a) * (r - 8), cy + Math.sin(a) * (r - 8));
    ctx.stroke();
    const letter = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[d];
    ctx.font = `900 ${Math.max(11, r * 0.3)}px system-ui, sans-serif`;
    ctx.fillStyle = letter === 'E' ? '#c94f42' : '#26303a';
    ctx.fillText(letter || String(d / 10), cx + Math.cos(a) * (r - 29), cy + Math.sin(a) * (r - 29));
  }
  // Fixed aeroplane symbol and lubber line.
  ctx.strokeStyle = '#ffb52e';
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r + 4);
  ctx.lineTo(cx, cy - r + 18);
  ctx.moveTo(cx - 16, cy + 8);
  ctx.lineTo(cx + 16, cy + 8);
  ctx.moveTo(cx, cy - 8);
  ctx.lineTo(cx, cy + 12);
  ctx.stroke();
  ctx.font = `800 ${Math.max(9, r * 0.2)}px system-ui, sans-serif`;
  ctx.fillStyle = '#5a4632';
  ctx.fillText('HEADING', cx, cy + r * 0.62);
}

// The full cockpit: panel across the bottom 40% of the screen, windshield
// pillars and glareshield framing the dawn ahead.
export function drawCockpit(ctx, w, h, plane, time, wind) {
  const panelTop = h * 0.64;
  // Windshield pillars and top rail.
  ctx.fillStyle = '#33404c';
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(w * 0.055, 0); ctx.lineTo(w * 0.11, panelTop); ctx.lineTo(0, panelTop + 30);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(w, 0); ctx.lineTo(w * 0.945, 0); ctx.lineTo(w * 0.89, panelTop); ctx.lineTo(w, panelTop + 30);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(0, 0, w, h * 0.045);
  ctx.beginPath();
  ctx.moveTo(w * 0.5 - 7, h * 0.045);
  ctx.lineTo(w * 0.5 + 7, h * 0.045);
  ctx.lineTo(w * 0.5 + 5, panelTop);
  ctx.lineTo(w * 0.5 - 5, panelTop);
  ctx.closePath();
  ctx.fillStyle = 'rgba(51,64,76,0.9)';
  ctx.fill();
  // Sun visor tint at the top of the glass.
  const tint = ctx.createLinearGradient(0, 0, 0, h * 0.22);
  tint.addColorStop(0, 'rgba(70,130,180,0.35)');
  tint.addColorStop(1, 'rgba(70,130,180,0)');
  ctx.fillStyle = tint;
  ctx.fillRect(w * 0.05, h * 0.045, w * 0.9, h * 0.18);

  // Glareshield and panel body.
  ctx.beginPath();
  ctx.moveTo(0, panelTop + 26);
  ctx.quadraticCurveTo(w / 2, panelTop - 34, w, panelTop + 26);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  const panelGrad = ctx.createLinearGradient(0, panelTop, 0, h);
  panelGrad.addColorStop(0, '#3d4a57');
  panelGrad.addColorStop(0.12, '#2c3742');
  panelGrad.addColorStop(1, '#1d262f');
  ctx.fillStyle = panelGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, panelTop + 26);
  ctx.quadraticCurveTo(w / 2, panelTop - 34, w, panelTop + 26);
  ctx.stroke();

  // Rivets along the glareshield.
  ctx.fillStyle = 'rgba(220,232,240,0.5)';
  for (let i = 0; i <= 24; i++) {
    const x = (i / 24) * w;
    const y = panelTop + 26 - Math.sin((i / 24) * Math.PI) * 44 + 12;
    ctx.beginPath();
    ctx.arc(x, y, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }

  const cy = panelTop + (h - panelTop) * 0.46;
  const r = Math.min(58, (h - panelTop) * 0.24);
  const cx = w / 2;
  const knots = plane.speed * 1.944;
  const feet = plane.y * 3.281;

  roundGauge(ctx, cx - r * 4.2, cy, r, 'KNOTS', knots, 0, 160,
    [0, 40, 80, 120, 160], (v) => String(v),
    [
      { from: 0, to: STALL_SPEED * 1.944, colour: '#ff5a4e' },
      { from: 58, to: 128, colour: '#4fd1a5' },
    ]);
  horizonGauge(ctx, cx - r * 2.1, cy, r, plane);
  roundGauge(ctx, cx, cy, r, 'ALT · 100 FT', feet / 100, 0, 80,
    [0, 20, 40, 60, 80], (v) => String(v), []);
  // Digital altitude window under the altimeter.
  ctx.beginPath();
  ctx.roundRect(cx - 88, cy + r + 4, 100, 28, 6);
  ctx.fillStyle = '#ffb52e';
  ctx.fill();
  ctx.font = '900 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#3a2400';
  ctx.fillText(`${Math.round(feet).toLocaleString('en-US')}`, cx - 38, cy + r + 19);

  headingGauge(ctx, cx + r * 2.1, cy, r, plane);
  ctx.font = '900 16px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${pad3(headingDegrees(plane.heading))}°`, cx + r * 2.1, cy + r + 18);

  // Vertical speed + RPM stacked small gauges.
  roundGauge(ctx, cx + r * 4.2, cy - r * 0.62, r * 0.62, 'V/S', plane.vy, -12, 12,
    [-10, 0, 10], (v) => String(v), [{ from: 0, to: 12, colour: '#4fd1a5' }]);
  roundGauge(ctx, cx + r * 4.2, cy + r * 0.78, r * 0.62, 'RPM ×100', plane.throttle * 26, 0, 28,
    [0, 14, 28], (v) => String(v), [{ from: 19, to: 25, colour: '#4fd1a5' }]);

  // Fuel and hull as small gauges left of the six-pack.
  roundGauge(ctx, cx - r * 6.05, cy - r * 0.62, r * 0.62, 'FUEL', clamp(plane.fuel, 0, 1.35) * 74, 0, 100,
    [0, 50, 100], (v) => String(v), [{ from: 0, to: 14, colour: '#ff5a4e' }]);
  roundGauge(ctx, cx - r * 6.05, cy + r * 0.78, r * 0.62, 'HULL %', clamp(plane.hull, 0, 1.25) * 80, 0, 100,
    [0, 50, 100], (v) => String(v), [{ from: 0, to: 28, colour: '#ff5a4e' }]);

  // Warning lamps row.
  const lamps = [
    ['STALL', plane.stallWarn, '#ff4438'],
    ['FUEL', plane.fuel < 0.16, '#ffb52e'],
    ['GEAR', plane.gearDown, '#4fd1a5'],
    ['THERMAL', plane.thermal > 0.25, '#5db9f5'],
  ];
  lamps.forEach(([text, lit, colour], i) => {
    const x = cx - 210 + i * 112;
    const y = panelTop + 30;
    ctx.beginPath();
    ctx.roundRect(x, y, 100, 30, 7);
    ctx.fillStyle = lit ? colour : 'rgba(255,255,255,0.1)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.font = '900 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = lit ? '#1d262f' : 'rgba(255,255,255,0.45)';
    ctx.fillText(text, x + 50, y + 16);
  });

  // Yoke: column and horns, turning with bank, pushing with pitch.
  const yokeX = cx - r * 2.1;
  const yokeY = h - 52 + clamp(plane.pitch, -0.6, 0.6) * 34;
  ctx.save();
  ctx.translate(yokeX, yokeY);
  ctx.rotate(clamp(plane.bank, -1.1, 1.1) * 0.85);
  ctx.strokeStyle = '#141a20';
  ctx.lineWidth = 15;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-96, -8);
  ctx.quadraticCurveTo(-60, 26, 0, 22);
  ctx.quadraticCurveTo(60, 26, 96, -8);
  ctx.stroke();
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.moveTo(-96, -8); ctx.lineTo(-104, -44);
  ctx.moveTo(96, -8); ctx.lineTo(104, -44);
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.roundRect(-34, 2, 68, 40, 10);
  ctx.fillStyle = '#26303a';
  ctx.fill();
  ctx.strokeStyle = '#8fa3b0';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = '900 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffb52e';
  ctx.fillText('✉ POST', 0, 23);
  ctx.restore();
  ctx.strokeStyle = '#141a20';
  ctx.lineWidth = 17;
  ctx.beginPath();
  ctx.moveTo(yokeX, h + 6);
  ctx.lineTo(yokeX, yokeY + 24);
  ctx.stroke();

  // Throttle quadrant right of the yoke, lever at the live setting.
  const quadX = cx + r * 2.1 + 30;
  const quadY = h - 118;
  ctx.beginPath();
  ctx.roundRect(quadX - 58, quadY, 116, 104, 12);
  ctx.fillStyle = '#26303a';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.font = '800 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#cfe6f5';
  ctx.fillText('THROTTLE', quadX - 26, quadY + 16);
  ctx.fillText('MIXTURE', quadX + 28, quadY + 16);
  for (const [offset, frac, colour] of [[-26, plane.throttle, '#ffb52e'], [28, 0.72, '#ff5a4e']]) {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(quadX + offset, quadY + 84);
    ctx.lineTo(quadX + offset, quadY + 30);
    ctx.stroke();
    const leverY = lerp(quadY + 84, quadY + 30, frac);
    ctx.strokeStyle = '#141a20';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(quadX + offset, quadY + 92);
    ctx.lineTo(quadX + offset, leverY);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(quadX + offset, leverY, 13, 0, Math.PI * 2);
    ctx.fillStyle = colour;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Mail sack on the right seat and a route chart clipped to the panel.
  const sackX = w - 128, sackY = h - 96;
  ctx.beginPath();
  ctx.ellipse(sackX, sackY, 58, 66, 0.12, 0, Math.PI * 2);
  ctx.fillStyle = '#c8a165';
  ctx.fill();
  ctx.strokeStyle = '#8a6a3e';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(sackX, sackY - 58, 30, 15, 0.12, 0, Math.PI * 2);
  ctx.fillStyle = '#a87f4c';
  ctx.fill();
  ctx.font = '900 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#5a3d1e';
  ctx.fillText('✉ MAIL', sackX, sackY + 2);
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillText('FIRST LIGHT', sackX, sackY + 24);

  const chartX = 56, chartY = h - 150;
  ctx.save();
  ctx.translate(chartX + 62, chartY + 62);
  ctx.rotate(-0.06);
  ctx.fillStyle = '#fdf6e0';
  ctx.fillRect(-62, -62, 124, 124);
  ctx.strokeStyle = '#b09a6a';
  ctx.lineWidth = 2;
  ctx.strokeRect(-62, -62, 124, 124);
  ctx.fillStyle = '#79c7e8';
  ctx.fillRect(-56, -56, 112, 112);
  ctx.fillStyle = '#7fc96e';
  for (const [ex, ey, er] of [[-16, 4, 26], [34, -22, 15], [-38, -30, 16], [8, 36, 18]]) {
    ctx.beginPath();
    ctx.ellipse(ex, ey, er, er * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#c94f42';
  ctx.lineWidth = 2.4;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(-30, 8);
  ctx.quadraticCurveTo(6, -30, 34, -22);
  ctx.quadraticCurveTo(30, 24, 8, 36);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = '800 10px system-ui, sans-serif';
  ctx.fillStyle = '#5a4632';
  ctx.fillText('DAWN ROUTE', 0, 52);
  ctx.restore();

  // Compass ball on the glareshield centre.
  const ballX = cx, ballY = panelTop + 6;
  ctx.beginPath();
  ctx.arc(ballX, ballY, 27, 0, Math.PI * 2);
  ctx.fillStyle = '#20262e';
  ctx.fill();
  ctx.strokeStyle = '#8fa3b0';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.arc(ballX, ballY, 22, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#f7f2e2';
  ctx.fillRect(ballX - 22, ballY - 22, 44, 44);
  ctx.font = '900 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const deg = headingDegrees(plane.heading);
  const cardinals = [[0, 'N'], [90, 'E'], [180, 'S'], [270, 'W']];
  for (const [d, letter] of cardinals) {
    let off = d - deg;
    while (off > 180) off -= 360;
    while (off < -180) off += 360;
    if (Math.abs(off) < 80) {
      ctx.fillStyle = letter === 'E' ? '#c94f42' : '#26303a';
      ctx.fillText(letter, ballX + off * 0.42, ballY);
    }
  }
  ctx.restore();
  ctx.fillStyle = '#ffb52e';
  ctx.beginPath();
  ctx.moveTo(ballX - 6, ballY - 30);
  ctx.lineTo(ballX + 6, ballY - 30);
  ctx.lineTo(ballX, ballY - 20);
  ctx.closePath();
  ctx.fill();

  void wind;
  void time;
}
