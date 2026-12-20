// aircraft-chase-model.js — Kestrel herself in chase view: a cream-and-coral
// high-wing mail plane drawn large and crisp in screen space, banking and
// pitching with the flight model, prop blurred, gear and control surfaces
// moving. She must read as a built aeroplane at thumbnail size.

import { clamp } from './math-camera.js';

// Draw the plane centred at (cx, cy) with wingspan `span` pixels.
// bank/pitch in radians, propAngle spins the blur disc, gear 0..1.
export function drawChasePlane(ctx, cx, cy, span, plane, time) {
  const bank = clamp(plane.bank, -1.1, 1.1);
  const pitch = clamp(plane.pitch, -0.6, 0.58);
  const buffetShake = plane.buffet > 0 ? Math.sin(time * 47) * plane.buffet * 3 : 0;
  ctx.save();
  ctx.translate(cx + buffetShake, cy - pitch * span * 0.16);
  ctx.rotate(-bank * 0.82);
  const s = span / 460; // design units: 460 px wingspan at s = 1
  ctx.scale(s, s * (1 - Math.abs(pitch) * 0.12));

  // Soft shadow-side underlay so she pops from bright terrain.
  ctx.save();
  ctx.translate(0, 14);
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = '#274b63';
  planeSilhouette(ctx);
  ctx.fill();
  ctx.restore();

  // Tailplane and fin first (behind the fuselage from chase view).
  ctx.fillStyle = '#f3e3c2';
  ctx.beginPath();
  ctx.moveTo(-88, 34); ctx.lineTo(-16, 22); ctx.lineTo(16, 22); ctx.lineTo(88, 34);
  ctx.lineTo(80, 48); ctx.lineTo(-80, 48);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,70,50,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Coral fin with the post horn roundel.
  ctx.beginPath();
  ctx.moveTo(-7, 30); ctx.lineTo(0, -52); ctx.lineTo(15, -46); ctx.lineTo(13, 30);
  ctx.closePath();
  ctx.fillStyle = '#ff6b4a';
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(4, -22, 11, 0, Math.PI * 2);
  ctx.fillStyle = '#fff6e0';
  ctx.fill();
  ctx.fillStyle = '#c94f42';
  ctx.font = '900 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('✉', 4, -21);

  // Main wing: high wing, coral tips, ailerons deflecting with bank input.
  const aileron = clamp(plane.bank * 26, -20, 20);
  wingPanel(ctx, -1, aileron);
  wingPanel(ctx, 1, -aileron);

  // Fuselage: tapered body from tail (near) to cowling (far).
  const body = ctx.createLinearGradient(0, -70, 0, 60);
  body.addColorStop(0, '#fff8e8');
  body.addColorStop(0.55, '#f7e7c8');
  body.addColorStop(1, '#e8cf9f');
  ctx.beginPath();
  ctx.moveTo(-30, 46);
  ctx.quadraticCurveTo(-38, -6, -24, -44);
  ctx.quadraticCurveTo(-12, -66, 0, -68);
  ctx.quadraticCurveTo(12, -66, 24, -44);
  ctx.quadraticCurveTo(38, -6, 30, 46);
  ctx.quadraticCurveTo(0, 58, -30, 46);
  ctx.closePath();
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,70,50,0.6)';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Coral cheatline and mail door.
  ctx.beginPath();
  ctx.moveTo(-33, 8);
  ctx.quadraticCurveTo(0, -2, 33, 8);
  ctx.lineTo(31, 24);
  ctx.quadraticCurveTo(0, 15, -31, 24);
  ctx.closePath();
  ctx.fillStyle = '#ff6b4a';
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,50,35,0.7)';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(9, -34, 17, 30);
  ctx.fillStyle = '#7a4b00';
  ctx.font = '800 10px system-ui, sans-serif';
  ctx.fillText('POST', 17.5, -18);

  // Cabin glazing with dawn reflection.
  const glass = ctx.createLinearGradient(-20, -58, 20, -30);
  glass.addColorStop(0, '#bfe9ff');
  glass.addColorStop(0.5, '#5fb2ef');
  glass.addColorStop(1, '#2e6ea8');
  ctx.beginPath();
  ctx.moveTo(-21, -34);
  ctx.quadraticCurveTo(-18, -58, 0, -60);
  ctx.quadraticCurveTo(18, -58, 21, -34);
  ctx.quadraticCurveTo(0, -27, -21, -34);
  ctx.closePath();
  ctx.fillStyle = glass;
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,70,100,0.8)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, -59); ctx.lineTo(0, -31);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.ellipse(-9, -48, 6, 11, 0.35, 0, Math.PI * 2);
  ctx.fill();

  // Registration on the rear fuselage.
  ctx.fillStyle = '#5a4632';
  ctx.font = '900 15px system-ui, sans-serif';
  ctx.fillText('KESTREL', 0, 40);

  // Landing gear: legs, spats and wheels; tucks away when raised.
  if (plane.gearDown) {
    for (const side of [-1, 1]) {
      ctx.strokeStyle = '#4a5560';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(side * 24, 34);
      ctx.lineTo(side * 52, 78);
      ctx.stroke();
      ctx.fillStyle = '#ff6b4a';
      ctx.beginPath();
      ctx.ellipse(side * 54, 82, 13, 19, side * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#26303a';
      ctx.beginPath();
      ctx.ellipse(side * 54, 94, 10, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e8eef2';
      ctx.beginPath();
      ctx.arc(side * 54, 94, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#4a5560';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, 48); ctx.lineTo(0, 76);
    ctx.stroke();
    ctx.fillStyle = '#26303a';
    ctx.beginPath();
    ctx.ellipse(0, 82, 8, 10, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Propeller blur disc ahead of the cowling, faster with throttle.
  const propR = 57;
  ctx.save();
  ctx.translate(0, -66);
  ctx.scale(1, 0.94);
  const disc = ctx.createRadialGradient(0, 0, 8, 0, 0, propR);
  disc.addColorStop(0, 'rgba(60,60,70,0.06)');
  disc.addColorStop(0.8, 'rgba(60,60,70,0.10)');
  disc.addColorStop(1, 'rgba(60,60,70,0.22)');
  ctx.beginPath();
  ctx.arc(0, 0, propR, 0, Math.PI * 2);
  ctx.fillStyle = disc;
  ctx.fill();
  const blades = 2;
  for (let i = 0; i < blades; i++) {
    const a = time * (14 + plane.throttle * 46) + (i * Math.PI * 2) / blades;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = 'rgba(52,44,38,0.5)';
    ctx.beginPath();
    ctx.ellipse(0, -propR * 0.52, 7.5, propR * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffb52e';
    ctx.beginPath();
    ctx.ellipse(0, -propR * 0.94, 7, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 11, 0, Math.PI * 2);
  ctx.fillStyle = '#ff6b4a';
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,50,35,0.8)';
  ctx.stroke();
  ctx.restore();

  // Exhaust shimmer and nav lights: red port, green starboard, white tail.
  navLight(ctx, -228, -16, '#ff4438');
  navLight(ctx, 228, -16, '#2ee66b');
  navLight(ctx, 0, 52, '#ffffff');
  ctx.restore();
}

function wingPanel(ctx, side, aileronDrop) {
  const rootX = side * 20;
  const tipX = side * 230;
  const grad = ctx.createLinearGradient(rootX, 0, tipX, 0);
  grad.addColorStop(0, '#fff3da');
  grad.addColorStop(0.78, '#f7e3ba');
  grad.addColorStop(1, '#ff8a5c');
  ctx.beginPath();
  ctx.moveTo(rootX, -38);
  ctx.lineTo(tipX, -30);
  ctx.quadraticCurveTo(side * 238, -18, tipX, -4);
  ctx.lineTo(side * 150, 2 + aileronDrop * 0.4);
  ctx.lineTo(rootX, 6);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,70,50,0.55)';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  // Aileron hinge line and flap.
  ctx.beginPath();
  ctx.moveTo(side * 128, -2);
  ctx.lineTo(side * 222, -8 + aileronDrop * 0.35);
  ctx.strokeStyle = 'rgba(90,70,50,0.45)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Strut from fuselage to wing.
  ctx.beginPath();
  ctx.moveTo(side * 26, 30);
  ctx.lineTo(side * 118, -6);
  ctx.strokeStyle = 'rgba(90,80,70,0.85)';
  ctx.lineWidth = 4;
  ctx.stroke();
}

function planeSilhouette(ctx) {
  ctx.beginPath();
  ctx.moveTo(-230, -28);
  ctx.lineTo(230, -28);
  ctx.lineTo(226, -2);
  ctx.lineTo(34, 8);
  ctx.lineTo(30, 48);
  ctx.lineTo(86, 40);
  ctx.lineTo(80, 52);
  ctx.lineTo(-80, 52);
  ctx.lineTo(-86, 40);
  ctx.lineTo(-30, 48);
  ctx.lineTo(-34, 8);
  ctx.lineTo(-226, -2);
  ctx.closePath();
}

function navLight(ctx, x, y, colour) {
  const glow = ctx.createRadialGradient(x, y, 1, x, y, 17);
  glow.addColorStop(0, colour);
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.beginPath();
  ctx.arc(x, y, 17, 0, Math.PI * 2);
  ctx.fillStyle = glow;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, 4.4, 0, Math.PI * 2);
  ctx.fillStyle = colour;
  ctx.fill();
}
