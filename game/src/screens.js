// EMBERLINE screens: the title (sorties, refits, feats, controls — the whole
// game readable before the first keypress) and the debrief grade stamp.

import { REFITS, FEATS } from './flight.js';
import { formatTime } from './hud.js';

export const SORTIES = [
  { name: 'Ember Rings', icon: '◎', par: '2:30',
    brief: 'Thread 8 rings: crater rim → lava river → village. Centre hits score double.',
    objective: (s) => `Ring ${Math.min(s.targetIndex + 1, 8)} of 8 — follow the ember beam` },
  { name: 'Coolant Drop', icon: '⬇', par: '3:00',
    brief: 'Drop coolant pods (SPACE) on 3 pads in the lava\u2019s path. Mind the night wind.',
    objective: (s) => `Pad ${Math.min(s.targetIndex + 1, 3)} of 3 — SPACE to drop, aim upwind` },
  { name: 'Storm Front', icon: '⚡', par: '2:45',
    brief: '6 gates inside the ash front: gusts, lightning, hull on the line. Armour helps.',
    objective: (s) => `Storm gate ${Math.min(s.targetIndex + 1, 6)} of 6 — ride the gusts` },
  { name: 'Free Flight', icon: '✦', par: '—',
    brief: 'The whole burning island, no clock. Buzz the crater, grease a landing on 09.',
    objective: () => 'Free flight — land on runway 09/27 when ready' },
];

const FONT = 'system-ui, sans-serif';
const text = (ctx, s, x, y, size, colour = '#f4ead8', align = 'left', weight = 600) => {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.fillText(s, x, y);
};
const card = (ctx, x, y, w, h, active) => {
  ctx.fillStyle = active ? 'rgba(64,32,18,0.88)' : 'rgba(10,12,28,0.78)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = active ? '#ff9a44' : 'rgba(255,170,90,0.30)';
  ctx.lineWidth = active ? 2.6 : 1.2;
  ctx.stroke();
};

export function drawTitle(ctx, W, H, state) {
  // Title block: name, one-line promise, objective — readable in a glance.
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(6,5,16,0.45)';
  ctx.beginPath(); ctx.roundRect(W / 2 - 430, 26, 860, 132, 18); ctx.fill();
  const grad = ctx.createLinearGradient(W / 2 - 300, 0, W / 2 + 300, 0);
  grad.addColorStop(0, '#ffd9a0'); grad.addColorStop(0.5, '#ff8c3a'); grad.addColorStop(1, '#ff5a28');
  ctx.fillStyle = grad;
  ctx.font = `900 76px ${FONT}`;
  ctx.fillText('E M B E R L I N E', W / 2, 102);
  text(ctx, 'VOLCANO STORM SORTIES — fly the fire-watch plane through ash, lava thermals and lightning',
    W / 2, 134, 16.5, '#ffe9c4', 'center', 700);

  // Sortie cards.
  const cw = 272, ch = 128, gap = 18;
  const x0 = W / 2 - (cw * 4 + gap * 3) / 2, y0 = H - 332;
  SORTIES.forEach((s, i) => {
    const x = x0 + i * (cw + gap);
    card(ctx, x, y0, cw, ch, state.sortie === i);
    text(ctx, `${i + 1}`, x + 24, y0 + 38, 20, '#ffb877', 'left', 800);
    text(ctx, `${s.icon} ${s.name}`, x + 52, y0 + 38, 21, '#ffe9c4', 'left', 800);
    text(ctx, `par ${s.par}`, x + cw - 18, y0 + 38, 13, '#cbbfa8', 'right', 600);
    wrap(ctx, s.brief, x + 20, y0 + 68, cw - 40, 15, 20, '#e9dfc9');
  });

  // Refit row: five fits, stat bars show the trade before you commit.
  const ry = y0 + ch + 16;
  text(ctx, 'REFIT  (Q to change)', x0 + 4, ry + 6, 13, '#ffb877', 'left', 800);
  const rw = (cw * 4 + gap * 3 - gap * 4) / 5;
  REFITS.forEach((r, i) => {
    const x = x0 + i * (rw + gap);
    card(ctx, x, ry + 16, rw, 92, state.refitIndex === i);
    text(ctx, r.name, x + rw / 2, ry + 42, 15.5, '#ffe9c4', 'center', 800);
    const bars = [['FUEL', r.fuel / 170], ['HULL', r.hull / 165], ['POWER', r.thrust / 1.28]];
    bars.forEach(([label, frac], j) => {
      const by = ry + 56 + j * 17;
      text(ctx, label, x + 14, by + 4, 9.5, '#cbbfa8', 'left', 700);
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.beginPath(); ctx.roundRect(x + 52, by - 4, rw - 66, 8, 4); ctx.fill();
      ctx.fillStyle = '#ff9a44';
      ctx.beginPath(); ctx.roundRect(x + 52, by - 4, (rw - 66) * Math.min(1, frac), 8, 4); ctx.fill();
    });
  });
  text(ctx, REFITS[state.refitIndex].note, W / 2, ry + 128, 14.5, '#ffd9a0', 'center', 600);

  // Feats earned so far + controls + the big start prompt.
  const earned = FEATS.filter(([id]) => state.feats.has(id)).length;
  text(ctx, `FEATS ${earned}/${FEATS.length}${earned ? ' — ' + FEATS.filter(([id]) => state.feats.has(id)).map(([, n]) => n).join(' · ') : ' — first ring, greaser landing, lava thermal…'}`,
    W / 2, H - 58, 13.5, '#cbbfa8', 'center', 600);
  text(ctx, '↑↓ pitch · ←→ bank to turn · R/F throttle · SPACE drop pod · G gear · B flaps · C chase/cockpit · 1–4 sortie · Q refit',
    W / 2, H - 34, 14, '#e9dfc9', 'center', 600);
  const pulse = 0.72 + Math.sin(state.t * 4) * 0.28;
  ctx.globalAlpha = pulse;
  text(ctx, '▶  PRESS ENTER TO FLY', W / 2, 196, 26, '#ffffff', 'center', 900);
  ctx.globalAlpha = 1;
}

function wrap(ctx, s, x, y, maxW, size, lh, colour) {
  ctx.font = `500 ${size}px ${FONT}`;
  ctx.fillStyle = colour;
  ctx.textAlign = 'left';
  const words = s.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxW && line) {
      ctx.fillText(line.trim(), x, yy); yy += lh; line = '';
    }
    line += word + ' ';
  }
  if (line.trim()) ctx.fillText(line.trim(), x, yy);
}

export function drawDebrief(ctx, W, H, state) {
  const d = state.debrief;
  ctx.fillStyle = 'rgba(5,4,14,0.62)';
  ctx.fillRect(0, 0, W, H);
  const w = 560, h = 470, x = W / 2 - w / 2, y = H / 2 - h / 2;
  card(ctx, x, y, w, h, true);
  text(ctx, 'SORTIE DEBRIEF', W / 2, y + 52, 15, '#ffb877', 'center', 800);
  text(ctx, d.title, W / 2, y + 92, 30, '#ffe9c4', 'center', 900);
  // Grade stamp, rotated like ink on a logbook.
  ctx.save();
  ctx.translate(x + w - 108, y + 128); ctx.rotate(-0.16);
  ctx.strokeStyle = d.grade === 'A' || d.grade === 'S' ? '#7dffb0' : '#ff9a44';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.roundRect(-52, -52, 104, 104, 14); ctx.stroke();
  text(ctx, d.grade, 0, 30, 72, ctx.strokeStyle, 'center', 900);
  ctx.restore();
  const rows = [
    ['Flight time', formatTime(d.time)],
    ['Mission score', String(d.score)],
    ['Targets cleared', d.targets],
    ['Best landing', d.landing ? `${d.landing.letter} · sink ${d.landing.sink} m/s · ${d.landing.centre} m off centre · ${d.landing.speed} m/s` : '—'],
    ['Hull remaining', `${Math.round(d.hull)} / ${state.refit.hull}`],
    ['Fuel remaining', `${Math.round(d.fuel)}`],
    ['Refit flown', state.refit.name],
    ['Feats earned', d.newFeats.length ? d.newFeats.join(' · ') : '—'],
  ];
  rows.forEach(([k, v], i) => {
    const ry = y + 150 + i * 34;
    text(ctx, k, x + 44, ry, 16, '#cbbfa8', 'left', 600);
    text(ctx, v, x + w - 44, ry, 16, '#f4ead8', 'right', 700);
  });
  text(ctx, d.verdict, W / 2, y + h - 66, 16.5, '#ffd9a0', 'center', 700);
  text(ctx, 'ENTER fly again · ESC title', W / 2, y + h - 32, 14, '#cbbfa8', 'center', 600);
}

export function drawPause(ctx, W, H) {
  ctx.fillStyle = 'rgba(5,4,14,0.55)';
  ctx.fillRect(0, 0, W, H);
  text(ctx, 'PAUSED', W / 2, H / 2 - 8, 44, '#ffe9c4', 'center', 900);
  text(ctx, 'P resume · ESC title', W / 2, H / 2 + 34, 16, '#cbbfa8', 'center', 600);
}
