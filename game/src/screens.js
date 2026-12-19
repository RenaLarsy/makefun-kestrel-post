// screens.js — title with mission cards, pause veil, and the debrief panel
// that grades the morning's work. Drawn over the live 3D scene so the
// archipelago is always the backdrop; the title cards report their rectangles
// back for mouse selection.

import { MISSIONS, debriefGrade, formatTime } from './missions.js';

const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';
const CREAM = '#fdf3dd';
const AMBER = '#ffb02e';
const CYAN = '#7fe3e0';

function panel(ctx, x, y, w, h, r = 16, alpha = 0.72) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = `rgba(10,16,30,${alpha})`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,130,0.5)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}
function text(ctx, str, x, y, size, col = CREAM, align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = col;
  ctx.fillText(str, x, y);
}
function wrap(ctx, str, maxWidth, size, weight = 600) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  const lines = [];
  let line = '';
  for (const word of str.split(' ')) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = trial;
  }
  if (line) lines.push(line);
  return lines;
}

export const CONTROL_LINES = [
  ['↑ ↓  or  W S', 'pitch (pull to climb)'],
  ['← →  or  A D', 'bank & turn'],
  ['R / F  (Shift/Ctrl)', 'throttle up / down'],
  ['SPACE', 'drop mail crate'],
  ['G', 'landing gear'],
  ['C', 'chase / cockpit camera'],
  ['M', 'mouse steering on/off'],
  ['P', 'pause'],
  ['ENTER', 'start / restart'],
];

export function drawTitle(ctx, width, height, game) {
  const s = height / 720;
  // Soft shade on the left so the masthead reads over the sunrise.
  const shade = ctx.createLinearGradient(0, 0, width * 0.72, 0);
  shade.addColorStop(0, 'rgba(10,14,30,0.55)');
  shade.addColorStop(1, 'rgba(10,14,30,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, width, height);

  text(ctx, '✉  THE DAWN MAIL RUN', 56 * s, 74 * s, 21 * s, CYAN, 'left', 800);
  ctx.font = `900 ${92 * s}px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(20,14,10,0.45)';
  ctx.fillText('KESTREL POST', 54 * s, 146 * s + 4 * s);
  ctx.fillStyle = '#fff6e0';
  ctx.fillText('KESTREL POST', 52 * s, 146 * s);
  text(ctx, 'Fly the mail over a waking archipelago — rings, crates,', 56 * s, 208 * s, 24 * s, '#ffe2ae', 'left', 600);
  text(ctx, 'a stranded boat, and one short grass-scented strip home.', 56 * s, 240 * s, 24 * s, '#ffe2ae', 'left', 600);

  // Controls card, top-right.
  const cw = 348 * s, cx = width - cw - 36 * s, cy = 40 * s;
  panel(ctx, cx, cy, cw, 316 * s, 14, 0.62);
  text(ctx, 'CONTROLS', cx + 22 * s, cy + 32 * s, 19 * s, AMBER, 'left', 800);
  CONTROL_LINES.forEach(([key, what], i) => {
    const y = cy + 68 * s + i * 29 * s;
    text(ctx, key, cx + 22 * s, y, 17.5 * s, CREAM, 'left', 800);
    text(ctx, what, cx + cw - 20 * s, y, 16.5 * s, 'rgba(253,243,221,0.78)', 'right', 600);
  });

  // Mission cards along the bottom.
  const cardW = (width - 112 * s - 3 * 18 * s) / 4;
  const cardH = 196 * s;
  const cardY = height - cardH - 64 * s;
  game.titleCards = [];
  MISSIONS.forEach((mission, i) => {
    const x = 56 * s + i * (cardW + 18 * s);
    const selected = game.selectedMission === mission.id;
    const hovered = game.hoverMission === mission.id;
    ctx.beginPath();
    ctx.roundRect(x, cardY, cardW, cardH, 16);
    ctx.fillStyle = selected ? 'rgba(66,38,16,0.88)' : hovered ? 'rgba(24,30,52,0.85)' : 'rgba(10,16,30,0.72)';
    ctx.fill();
    ctx.strokeStyle = selected ? AMBER : 'rgba(255,196,130,0.45)';
    ctx.lineWidth = selected ? 3.4 : 1.6;
    ctx.stroke();
    const icons = { rings: '◎', mail: '✉', rescue: '✚', free: '☀' };
    text(ctx, icons[mission.id], x + 24 * s, cardY + 40 * s, 34 * s, selected ? AMBER : CYAN, 'left', 800);
    text(ctx, `${i + 1}`, x + cardW - 24 * s, cardY + 36 * s, 20 * s, 'rgba(253,243,221,0.55)', 'right', 800);
    text(ctx, mission.name, x + 24 * s, cardY + 82 * s, 26 * s, CREAM, 'left', 800);
    text(ctx, mission.tag, x + 24 * s, cardY + 110 * s, 17 * s, AMBER, 'left', 700);
    wrap(ctx, mission.brief, cardW - 44 * s, 16.5 * s).slice(0, 3).forEach((line, li) => {
      text(ctx, line, x + 24 * s, cardY + (138 + li * 22) * s, 16.5 * s, 'rgba(253,243,221,0.85)', 'left', 600);
    });
    game.titleCards.push({ id: mission.id, x, y: cardY, w: cardW, h: cardH });
  });
  const pulse = 0.72 + 0.28 * Math.sin(game.time * 3.2);
  ctx.globalAlpha = pulse;
  text(ctx, 'Press ENTER or click a card to fly  ·  keys 1–4 choose the job',
    width / 2, height - 32 * s, 21 * s, '#fff6e0', 'center', 800);
  ctx.globalAlpha = 1;
}

export function drawPause(ctx, width, height, game) {
  const s = height / 720;
  ctx.fillStyle = 'rgba(8,12,26,0.55)';
  ctx.fillRect(0, 0, width, height);
  const w = 560 * s, h = 420 * s, x = width / 2 - w / 2, y = height / 2 - h / 2;
  panel(ctx, x, y, w, h, 18, 0.88);
  text(ctx, 'PAUSED', width / 2, y + 58 * s, 44 * s, AMBER, 'center', 900);
  text(ctx, 'The Kestrel hangs in the dawn, patient as postage.', width / 2, y + 104 * s, 19 * s, '#ffe2ae', 'center', 600);
  CONTROL_LINES.slice(0, 7).forEach(([key, what], i) => {
    const ly = y + 150 * s + i * 30 * s;
    text(ctx, key, x + 56 * s, ly, 18 * s, CREAM, 'left', 800);
    text(ctx, what, x + w - 56 * s, ly, 17 * s, 'rgba(253,243,221,0.8)', 'right', 600);
  });
  text(ctx, 'P to resume  ·  ENTER to restart  ·  ESC for title', width / 2, y + h - 36 * s, 19 * s, CYAN, 'center', 800);
  void game;
}

// Debrief: grade stamp, the story of the flight in numbers, next-step keys.
export function drawDebrief(ctx, width, height, game) {
  const s = height / 720;
  const { plane, mission } = game;
  ctx.fillStyle = 'rgba(8,12,26,0.26)';
  ctx.fillRect(0, 0, width, height);
  const w = 640 * s, h = 512 * s, x = width / 2 - w / 2, y = height / 2 - h / 2;
  panel(ctx, x, y, w, h, 20, 0.9);
  const def = MISSIONS.find((m) => m.id === mission.id);
  const { grade, title } = debriefGrade(mission, plane);

  text(ctx, plane.crashed ? 'FLIGHT REPORT' : `${def.name} — DEBRIEF`, width / 2, y + 50 * s, 25 * s, CYAN, 'center', 800);
  if (plane.crashed) {
    text(ctx, plane.crashReason, width / 2, y + 104 * s, 36 * s, '#ff8a7a', 'center', 900);
    text(ctx, 'The mail is soggy, the postmistress is silent,', width / 2, y + 146 * s, 20 * s, '#ffe2ae', 'center', 600);
    text(ctx, 'but dawn comes again tomorrow.', width / 2, y + 174 * s, 20 * s, '#ffe2ae', 'center', 600);
  } else {
    // Grade stamp, slightly rotated like ink on a waybill.
    ctx.save();
    ctx.translate(x + w - 118 * s, y + 128 * s);
    ctx.rotate(-0.14);
    ctx.strokeStyle = grade === 'S' || grade === 'A' ? '#5ee08a' : AMBER;
    ctx.lineWidth = 4 * s;
    ctx.beginPath();
    ctx.arc(0, 0, 58 * s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 48 * s, 0, Math.PI * 2);
    ctx.lineWidth = 1.8 * s;
    ctx.stroke();
    text(ctx, grade, 0, 3 * s, 62 * s, grade === 'S' || grade === 'A' ? '#5ee08a' : AMBER, 'center', 900);
    ctx.restore();
    text(ctx, title, x + 52 * s, y + 112 * s, 34 * s, CREAM, 'left', 900);
    text(ctx, mission.complete ? 'Job complete.' : 'Back on the ground.', x + 52 * s, y + 150 * s, 20 * s, '#ffe2ae', 'left', 600);
  }

  const lines = [];
  lines.push(['Flight time', formatTime(mission.elapsed)]);
  if (mission.id === 'rings') {
    lines.push(['Rings threaded', `${mission.nextRing} / 8`]);
    if (mission.ringSplits.length) {
      lines.push(['Fastest split', `${Math.min(...mission.ringSplits.map((t, i) =>
        t - (mission.ringSplits[i - 1] || 0))).toFixed(1)} s`]);
    }
  }
  if (mission.id === 'mail') {
    lines.push(['Pads delivered', `${Object.keys(mission.padsDone).length} / 3`]);
    for (const [pad, score] of Object.entries(mission.padsDone)) {
      lines.push([`  ${pad} pad`, `${score} pts`]);
    }
  }
  if (mission.id === 'rescue') {
    lines.push(['Circles over the boat', `${mission.circles} / 2`]);
    lines.push(['Fuel remaining', `${Math.round(plane.fuel)}%`]);
  }
  if (mission.bestLanding) {
    lines.push(['Best landing', `${mission.bestLanding.grade} — ${mission.bestLanding.label}`]);
    lines.push(['Touchdown sink', `${mission.bestLanding.sinkRate.toFixed(1)} m/s · ${Math.round(mission.bestLanding.centreOffset)} m off centre`]);
  }
  lines.push(['Hull remaining', `${Math.round(plane.hull)}%`]);
  if (mission.id !== 'free') lines.push(['Mission score', String(mission.score)]);

  let ly = y + 208 * s;
  for (const [label, value] of lines.slice(0, 7)) {
    text(ctx, label, x + 56 * s, ly, 20 * s, 'rgba(253,243,221,0.82)', 'left', 600);
    text(ctx, value, x + w - 56 * s, ly, 20 * s, CREAM, 'right', 800);
    ctx.strokeStyle = 'rgba(255,196,130,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 56 * s, ly + 17 * s);
    ctx.lineTo(x + w - 56 * s, ly + 17 * s);
    ctx.stroke();
    ly += 34 * s;
  }
  text(ctx, 'ENTER — fly it again      ESC — title screen', width / 2, y + h - 40 * s, 21 * s, AMBER, 'center', 800);
}
