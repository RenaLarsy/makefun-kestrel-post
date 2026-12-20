// title-debrief-screens.js — the title screen with its four job cards and
// refit bench, the pause/help veil, and the debrief: grade stamp, medal,
// feats, flight numbers and the between-job refit choice. Drawn over the
// live dawn world so the game never stops looking like flying.

import { clamp, formatClock } from './math-camera.js';
import { JOBS, medalFor } from './missions-jobs.js';
import { panel, label } from './hud-instruments.js';

export const REFITS = [
  { id: 'tank', name: 'LONG-RANGE TANK', detail: '+35% fuel for the rescue run' },
  { id: 'prop', name: 'SLICK PROP', detail: '+12% thrust and top speed' },
  { id: 'hull', name: 'REINFORCED HULL', detail: '+25% hull for rough fields' },
];

// Card rectangles for the title screen; input uses the same geometry.
export function jobCardRects(w, h) {
  const cardW = Math.min(272, (w - 150) / 4);
  const cardH = 216;
  const gap = 18;
  const total = cardW * 4 + gap * 3;
  const x0 = w / 2 - total / 2;
  const y = h * 0.465;
  return JOBS.map((job, i) => ({ job, x: x0 + i * (cardW + gap), y, w: cardW, h: cardH }));
}

export function drawTitle(ctx, w, h, selected, refit, time) {
  // Soft dawn veil so text sits on the world without hiding it.
  const veil = ctx.createLinearGradient(0, 0, 0, h);
  veil.addColorStop(0, 'rgba(24,52,84,0.34)');
  veil.addColorStop(0.45, 'rgba(24,52,84,0.12)');
  veil.addColorStop(1, 'rgba(24,52,84,0.42)');
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, w, h);

  label(ctx, '✉  FIRST LIGHT POST  ·  DAWNWICK AIRFIELD', w / 2, h * 0.1, 16, '#ffe1a8', 'center', 900);
  ctx.save();
  ctx.shadowColor = 'rgba(90,40,0,0.45)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 4;
  label(ctx, 'KESTREL POST', w / 2, h * 0.19, Math.min(92, w * 0.075), '#ffffff', 'center', 900);
  ctx.restore();
  label(ctx, '— First Light Mail Run —', w / 2, h * 0.265, 30, '#ffd977', 'center', 800);
  label(ctx, 'Fly the mail plane over a waking archipelago. Rings, crates, a rescue, or the whole sunrise.',
    w / 2, h * 0.325, 17, '#ffffff', 'center', 700);

  // Job cards.
  for (const rect of jobCardRects(w, h)) {
    const { job } = rect;
    const active = job.id === selected;
    const lift = active ? -10 + Math.sin(time * 3) * 2 : 0;
    ctx.save();
    ctx.translate(0, lift);
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 18);
    ctx.fillStyle = active ? 'rgba(255,252,244,0.97)' : 'rgba(18,34,48,0.78)';
    ctx.fill();
    ctx.strokeStyle = active ? job.colour : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = active ? 4.5 : 1.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, 12, 6);
    ctx.fillStyle = job.colour;
    ctx.fill();
    label(ctx, job.icon, rect.x + rect.w / 2, rect.y + 52, 44, active ? '#26303a' : job.colour, 'center', 900);
    label(ctx, job.title, rect.x + rect.w / 2, rect.y + 92, 21, active ? '#26303a' : '#ffffff', 'center', 900);
    wrapText(ctx, job.blurb, rect.x + rect.w / 2, rect.y + 118, rect.w - 30, 15, active ? '#41505e' : '#d9ecf8', 700);
    wrapText(ctx, job.detail, rect.x + rect.w / 2, rect.y + 152, rect.w - 30, 12.5, active ? '#7a6a4a' : '#9fd4f7', 700);
    // Key chip.
    ctx.beginPath();
    ctx.roundRect(rect.x + rect.w / 2 - 17, rect.y + rect.h - 34, 34, 24, 7);
    ctx.fillStyle = active ? job.colour : 'rgba(255,255,255,0.16)';
    ctx.fill();
    label(ctx, job.key, rect.x + rect.w / 2, rect.y + rect.h - 21, 14, active ? '#ffffff' : '#ffffff', 'center', 900);
    ctx.restore();
  }

  // Refit bench and start prompt.
  const refitInfo = REFITS.find((r) => r.id === refit);
  panel(ctx, w / 2 - 330, h * 0.465 + 232, 660, 44, 12);
  label(ctx, `REFIT  [TAB]  ${refitInfo.name} — ${refitInfo.detail}`,
    w / 2, h * 0.465 + 255, 15.5, '#ffe1a8', 'center', 800);
  const pulse = 0.75 + Math.sin(time * 4) * 0.25;
  ctx.save();
  ctx.globalAlpha = pulse;
  label(ctx, 'ENTER  ·  TAKE OFF INTO THE SUNRISE', w / 2, h - 64, 22, '#ffffff', 'center', 900);
  ctx.restore();
  label(ctx, 'Arrows / WASD fly · R/F throttle · SPACE drop · G gear · C camera · M mouse · H help',
    w / 2, h - 32, 14, 'rgba(255,255,255,0.92)', 'center', 700);
}

function wrapText(ctx, text, cx, y, maxWidth, size, colour, weight) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  const words = text.split(' ');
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
  lines.forEach((l, i) => label(ctx, l, cx, y + i * (size + 4), size, colour, 'center', weight));
}

export function drawHelp(ctx, w, h) {
  ctx.fillStyle = 'rgba(14,28,42,0.66)';
  ctx.fillRect(0, 0, w, h);
  const pw = Math.min(760, w - 80), ph = Math.min(560, h - 80);
  const x = w / 2 - pw / 2, y = h / 2 - ph / 2;
  panel(ctx, x, y, pw, ph, 20);
  label(ctx, 'FLYING KESTREL', w / 2, y + 42, 30, '#ffffff', 'center', 900);
  const rows = [
    ['↑ ↓  or  W S', 'Pitch — pull ↓ to climb, push ↑ to descend'],
    ['← →  or  A D', 'Bank — bank is what turns her'],
    ['R / F', 'Throttle up / down (Shift / Ctrl too)'],
    ['SPACE', 'Drop a mail crate (Mail Drop)'],
    ['G', 'Landing gear up / down'],
    ['C', 'Chase / cockpit camera'],
    ['M', 'Mouse steering on / off'],
    ['TAB', 'Cycle refit on title & debrief'],
    ['P / ESC', 'Pause · back to title'],
    ['ENTER', 'Start job · finish to debrief'],
  ];
  rows.forEach(([keys, what], i) => {
    const ry = y + 92 + i * 36;
    ctx.beginPath();
    ctx.roundRect(x + 44, ry - 15, 168, 30, 8);
    ctx.fillStyle = 'rgba(255,181,46,0.92)';
    ctx.fill();
    label(ctx, keys, x + 128, ry + 1, 14.5, '#3a2400', 'center', 900);
    label(ctx, what, x + 234, ry + 1, 16, '#eaf5fc', 'left', 700);
  });
  label(ctx, 'Stall below 45 kt · PAPI two-white-two-red is on profile · thermals give free lift · aim mail upwind',
    w / 2, y + ph - 58, 14.5, '#ffe1a8', 'center', 800);
  label(ctx, 'H or ESC to close', w / 2, y + ph - 28, 13, '#9fd4f7', 'center', 700);
}

export function drawPause(ctx, w, h) {
  ctx.fillStyle = 'rgba(14,28,42,0.5)';
  ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - 240, h / 2 - 110, 480, 220, 20);
  label(ctx, 'PAUSED', w / 2, h / 2 - 58, 40, '#ffffff', 'center', 900);
  label(ctx, 'The dawn waits for no one — well, just this once.', w / 2, h / 2 - 12, 15, '#cfe6f5', 'center', 700);
  label(ctx, 'P resume · H help · ESC title', w / 2, h / 2 + 34, 16, '#ffe1a8', 'center', 800);
}

// Debrief: stamp, medal, numbers, feats and the refit choice for next time.
export function drawDebrief(ctx, w, h, job, plane, refit, time) {
  ctx.fillStyle = 'rgba(14,28,42,0.42)';
  ctx.fillRect(0, 0, w, h);
  const pw = Math.min(820, w - 70), ph = Math.min(600, h - 60);
  const x = w / 2 - pw / 2, y = h / 2 - ph / 2;
  ctx.beginPath();
  ctx.roundRect(x, y, pw, ph, 22);
  ctx.fillStyle = 'rgba(255,250,238,0.97)';
  ctx.fill();
  ctx.strokeStyle = '#d9b878';
  ctx.lineWidth = 3;
  ctx.stroke();
  // Perforated postcard edge.
  ctx.fillStyle = '#e8d5a8';
  for (let px = x + 16; px < x + pw - 10; px += 26) {
    ctx.beginPath();
    ctx.arc(px, y + 10, 4, 0, Math.PI * 2);
    ctx.arc(px, y + ph - 10, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  const jobInfo = JOBS.find((j) => j.id === job.id);
  label(ctx, '✉  FIRST LIGHT POST · DEBRIEF', w / 2, y + 44, 15, '#a87f4c', 'center', 900);
  label(ctx, jobInfo ? jobInfo.title : 'FLIGHT', w / 2, y + 84, 42, '#26303a', 'center', 900);

  // Grade stamp, rotated like a postmark.
  const medal = medalFor(job);
  const stampText = plane.crashed ? 'PRANGED'
    : plane.ditched ? 'DITCHED'
      : job.done ? medal : 'FLOWN';
  ctx.save();
  ctx.translate(x + pw - 132, y + 104);
  ctx.rotate(-0.21);
  ctx.strokeStyle = plane.crashed ? '#c0392b' : '#c94f42';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(-92, -34, 184, 68, 10);
  ctx.stroke();
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(-84, -27, 168, 54, 7);
  ctx.stroke();
  label(ctx, stampText, 0, 2, 30, plane.crashed ? '#c0392b' : '#c94f42', 'center', 900);
  ctx.restore();
  // Postmark circles.
  ctx.save();
  ctx.translate(x + 104, y + 104);
  ctx.strokeStyle = 'rgba(90,110,140,0.65)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  ctx.stroke();
  label(ctx, 'DAWNWICK', 0, -9, 11, 'rgba(90,110,140,0.9)', 'center', 900);
  label(ctx, '06:12', 0, 9, 13, 'rgba(90,110,140,0.9)', 'center', 900);
  ctx.restore();

  const landing = plane.bestLanding;
  const rows = [
    ['Mission score', String(job.score)],
    ['Flight time', formatClock(job.time)],
    ['Best landing', landing ? `${landing.label} · ${landing.score}/1000` : '—'],
    ['Touchdown sink', landing ? `${landing.sink.toFixed(1)} m/s · ${Math.abs(Math.round(landing.across))} m off centre` : '—'],
    ['Hull remaining', `${Math.round(clamp(plane.hull, 0, 1.25) * 80)}%`],
    ['Fuel remaining', `${Math.round(clamp(plane.fuel, 0, 1.35) * 74)} L`],
  ];
  if (job.id === 'rings') rows.splice(1, 0, ['Rings threaded', `${job.next} / 8 · ${job.centred} dead centre`]);
  if (job.id === 'mail') rows.splice(1, 0, ['Pads served', `${job.delivered.length} / 3 · ${job.cratesLeft} crates spare`]);
  if (job.id === 'rescue') rows.splice(1, 0, ['Position marked', job.marked ? 'YES — boat found' : 'not yet']);
  if (job.id === 'free') rows.splice(1, 0, ['Landmarks buzzed', `${job.seen.size} / 6`]);

  const rowY = y + 150;
  rows.forEach(([name, value], i) => {
    const ry = rowY + i * 37;
    if (i % 2 === 0) {
      ctx.fillStyle = 'rgba(217,184,120,0.16)';
      ctx.fillRect(x + 48, ry - 16, pw - 96, 32);
    }
    label(ctx, name, x + 68, ry, 16.5, '#5a4632', 'left', 700);
    label(ctx, value, x + pw - 68, ry, 17.5, '#26303a', 'right', 900);
  });

  // Feats as little medal ribbons.
  const featsY = rowY + rows.length * 37 + 22;
  label(ctx, 'FEATS', x + 68, featsY, 13, '#a87f4c', 'left', 900);
  if (job.feats.length === 0) {
    label(ctx, 'None yet — fly it again, bolder.', x + 140, featsY, 14.5, '#8a7a5c', 'left', 700);
  } else {
    let fx = x + 140;
    for (const featName of job.feats.slice(0, 4)) {
      ctx.font = '800 14px system-ui, sans-serif';
      const fw = ctx.measureText(featName).width + 44;
      if (fx + fw > x + pw - 48) break;
      ctx.beginPath();
      ctx.roundRect(fx, featsY - 16, fw, 32, 16);
      ctx.fillStyle = '#ffb52e';
      ctx.fill();
      label(ctx, `★ ${featName}`, fx + fw / 2, featsY + 1, 14, '#5a3d00', 'center', 800);
      fx += fw + 12;
    }
  }

  const refitInfo = REFITS.find((r) => r.id === refit);
  const footY = y + ph - 86;
  ctx.beginPath();
  ctx.roundRect(x + 48, footY, pw - 96, 44, 12);
  ctx.fillStyle = '#26303a';
  ctx.fill();
  label(ctx, `NEXT REFIT  [TAB]  ${refitInfo.name} — ${refitInfo.detail}`,
    w / 2, footY + 23, 15.5, '#ffe1a8', 'center', 800);
  const pulse = 0.75 + Math.sin(time * 4) * 0.25;
  ctx.save();
  ctx.globalAlpha = pulse;
  label(ctx, 'ENTER fly again · 1–4 pick a job · ESC title', w / 2, y + ph - 24, 16, '#5a4632', 'center', 900);
  ctx.restore();
}
