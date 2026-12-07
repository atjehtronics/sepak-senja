// Drawing only: the world's state and the current screen in, pixels out. The
// 1280x720 playfield is scaled to fit the window and centred, the margin
// filled with the backdrop colour. A dusk sky, floodlights and a jumping crowd
// frame a striped pitch; players are numbered discs in two readable kits, the
// ball casts a shadow and grows as a shot climbs. Text that holds a number is
// rebuilt only when the number changes, so a frame allocates nothing.

import { BALL, CENTRE, FIELD, FONT, GOAL, PALETTE, PITCH, TEAMS } from './config.js';
import { PHASE_GOAL } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** A tiny deterministic hash, so the crowd dots never need Math.random. */
function hash(n) {
  let t = (n * 2654435761) >>> 0;
  t ^= t >>> 15;
  t = Math.imul(t, 2246822519) >>> 0;
  t = (t ^ (t >>> 13)) >>> 0;
  return t / 4294967296;
}

const CROWD_COLOURS = ['#ffd166', '#e63946', '#0aa5a5', '#f8f4ec', '#c9b8d6', '#7ee081', '#ff8c42'];
const HOARDINGS = ['SEPAK SENJA', 'DUSK LEAGUE', 'STREET SOCCER', 'MAKE.FUN', '5-A-SIDE', 'SEPAK SENJA'];
const TITLE_CONTROLS = [
  ['Move', 'WASD / Arrows'],
  ['Shoot', 'Space'],
  ['Pass', 'X'],
  ['Sprint', 'Shift'],
  ['Switch', 'Tab'],
];

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

function formatClock(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${minutes}:${secs < 10 ? '0' : ''}${secs}`;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const scoreLabel = cachedLabel('');
  const clockLabel = cachedLabel('');
  const bestLabel = cachedLabel('Best: ');
  const staminaLabel = cachedLabel('');

  // The crowd: fixed dots across the stand, each with its own jump phase.
  const crowd = [];
  for (let i = 0; i < 260; i += 1) {
    crowd.push({
      x: 14 + hash(i * 3 + 1) * (FIELD.width - 28),
      y: 96 + hash(i * 3 + 2) * 44,
      colour: CROWD_COLOURS[Math.floor(hash(i * 3 + 3) * CROWD_COLOURS.length)],
      phase: hash(i * 7 + 5) * Math.PI * 2,
      size: 2.4 + hash(i * 11 + 9) * 1.8,
    });
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight = '') {
    const key = `${weight}${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight} ${size}px ${FONT}`.trim());
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function roundRect(x, y, width, height, radius) {
    context.beginPath();
    context.moveTo(x + radius, y);
    context.arcTo(x + width, y, x + width, y + height, radius);
    context.arcTo(x + width, y + height, x, y + height, radius);
    context.arcTo(x, y + height, x, y, radius);
    context.arcTo(x, y, x + width, y, radius);
    context.closePath();
  }

  const softShadow = context.createRadialGradient(0, 0, 0.15, 0, 0, 1);
  softShadow.addColorStop(0, 'rgba(0, 0, 0, 0.36)');
  softShadow.addColorStop(0.55, 'rgba(0, 0, 0, 0.18)');
  softShadow.addColorStop(1, 'rgba(0, 0, 0, 0)');

  function drawShadow(x, y, rx, ry, alpha = 1) {
    context.save();
    context.translate(x, y);
    context.scale(Math.max(2, rx), Math.max(2, ry));
    if (alpha < 1) context.globalAlpha *= alpha;
    context.fillStyle = softShadow;
    context.beginPath();
    context.arc(0, 0, 1, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function drawSky(state) {
    const sky = context.createLinearGradient(0, 0, 0, 150);
    sky.addColorStop(0, PALETTE.skyTop);
    sky.addColorStop(0.55, PALETTE.skyMid);
    sky.addColorStop(1, PALETTE.skyLow);
    context.fillStyle = sky;
    context.fillRect(0, 0, FIELD.width, 150);
    // The low sun, half-sunk behind the stand roof.
    const glow = context.createRadialGradient(1050, 66, 4, 1050, 66, 90);
    glow.addColorStop(0, 'rgba(255,179,71,0.9)');
    glow.addColorStop(1, 'rgba(255,179,71,0)');
    context.fillStyle = glow;
    context.fillRect(950, -24, 200, 180);
    context.fillStyle = PALETTE.sun;
    context.beginPath();
    context.arc(1050, 66, 24, 0, Math.PI * 2);
    context.fill();
    // Floodlight towers and their cones of light.
    for (const towerX of [96, 1184]) {
      context.strokeStyle = '#3a3348';
      context.lineWidth = 6;
      context.beginPath();
      context.moveTo(towerX, 86);
      context.lineTo(towerX, 18);
      context.stroke();
      context.fillStyle = '#3a3348';
      context.fillRect(towerX - 26, 8, 52, 14);
      context.fillStyle = '#fff6c9';
      for (let lamp = 0; lamp < 4; lamp += 1) {
        context.beginPath();
        context.arc(towerX - 18 + lamp * 12, 15, 4, 0, Math.PI * 2);
        context.fill();
      }
      const cone = context.createLinearGradient(0, 20, 0, PITCH.bottom);
      cone.addColorStop(0, 'rgba(255,246,201,0.10)');
      cone.addColorStop(1, 'rgba(255,246,201,0)');
      context.fillStyle = cone;
      context.beginPath();
      context.moveTo(towerX - 24, 22);
      context.lineTo(towerX + 24, 22);
      context.lineTo(towerX + 190, PITCH.bottom);
      context.lineTo(towerX - 190, PITCH.bottom);
      context.closePath();
      context.fill();
    }
    // The stand: roof, rows, and a crowd that jumps when it is excited.
    context.fillStyle = PALETTE.standRoof;
    context.fillRect(0, 84, FIELD.width, 6);
    context.fillStyle = PALETTE.stand;
    context.fillRect(0, 90, FIELD.width, 60);
    const jump = state.crowd;
    for (const dot of crowd) {
      const lift = jump > 0.3 ? (4 + 5 * Math.sin(state.elapsed * 9 + dot.phase)) * jump : 0;
      context.fillStyle = dot.colour;
      context.beginPath();
      context.arc(dot.x, dot.y - Math.max(0, lift), dot.size, 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = 'rgba(0,0,0,0.25)';
    context.fillRect(0, 144, FIELD.width, 6);
  }

  function drawHoardings() {
    context.fillStyle = PALETTE.board;
    context.fillRect(0, PITCH.bottom, FIELD.width, FIELD.height - PITCH.bottom);
    const cell = FIELD.width / HOARDINGS.length;
    context.textBaseline = 'middle';
    for (let i = 0; i < HOARDINGS.length; i += 1) {
      context.fillStyle = i % 2 === 0 ? '#262b38' : '#20242e';
      context.fillRect(i * cell, PITCH.bottom + 6, cell - 4, FIELD.height - PITCH.bottom - 12);
      text(HOARDINGS[i], i * cell + cell / 2, PITCH.bottom + 36, 17, PALETTE.boardText, 'center', '700');
    }
  }

  function drawPitch() {
    const stripes = 10;
    const stripeWidth = (PITCH.right - PITCH.left) / stripes;
    for (let i = 0; i < stripes; i += 1) {
      context.fillStyle = i % 2 === 0 ? PALETTE.pitchA : PALETTE.pitchB;
      context.fillRect(PITCH.left + i * stripeWidth, PITCH.top, stripeWidth + 1, PITCH.bottom - PITCH.top);
    }
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    context.strokeRect(PITCH.left, PITCH.top, PITCH.right - PITCH.left, PITCH.bottom - PITCH.top);
    // Halfway line and centre circle.
    context.beginPath();
    context.moveTo(CENTRE.x, PITCH.top);
    context.lineTo(CENTRE.x, PITCH.bottom);
    context.stroke();
    context.beginPath();
    context.arc(CENTRE.x, CENTRE.y, 80, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(CENTRE.x, CENTRE.y, 4, 0, Math.PI * 2);
    context.fill();
    // Penalty boxes, goal areas, spots and arcs, both ends.
    for (const side of [1, -1]) {
      const lineX = side === 1 ? PITCH.left : PITCH.right;
      const boxDepth = 130;
      const boxTop = CENTRE.y - 150;
      const areaDepth = 58;
      const areaTop = CENTRE.y - 95;
      context.strokeRect(
        side === 1 ? lineX : lineX - boxDepth,
        boxTop,
        boxDepth,
        300,
      );
      context.strokeRect(
        side === 1 ? lineX : lineX - areaDepth,
        areaTop,
        areaDepth,
        190,
      );
      const spotX = side === 1 ? lineX + 95 : lineX - 95;
      context.beginPath();
      context.arc(spotX, CENTRE.y, 4, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.arc(spotX, CENTRE.y, 78, side === 1 ? -0.9 : Math.PI - 0.9, side === 1 ? 0.9 : Math.PI + 0.9);
      context.stroke();
    }
    // Corner arcs.
    for (const [cx, cy, start] of [
      [PITCH.left, PITCH.top, 0],
      [PITCH.right, PITCH.top, Math.PI / 2],
      [PITCH.right, PITCH.bottom, Math.PI],
      [PITCH.left, PITCH.bottom, Math.PI * 1.5],
    ]) {
      context.beginPath();
      context.arc(cx, cy, 18, start, start + Math.PI / 2);
      context.stroke();
    }
  }

  function drawGoal(side) {
    // side +1: the left goal (home's); -1: the right goal (away's).
    const lineX = side === 1 ? PITCH.left : PITCH.right;
    const netX = side === 1 ? lineX - GOAL.depth : lineX;
    const top = CENTRE.y - GOAL.mouth / 2;
    context.fillStyle = 'rgba(255,255,255,0.10)';
    context.fillRect(netX, top, GOAL.depth, GOAL.mouth);
    context.strokeStyle = 'rgba(255,255,255,0.45)';
    context.lineWidth = 1;
    for (let gx = 0; gx <= GOAL.depth; gx += 10) {
      context.beginPath();
      context.moveTo(netX + gx, top);
      context.lineTo(netX + gx, top + GOAL.mouth);
      context.stroke();
    }
    for (let gy = 0; gy <= GOAL.mouth; gy += 12) {
      context.beginPath();
      context.moveTo(netX, top + gy);
      context.lineTo(netX + GOAL.depth, top + gy);
      context.stroke();
    }
    // Posts and crossbar, bright white against the dusk.
    context.fillStyle = '#ffffff';
    context.fillRect(lineX - 4, top - 4, 8, 8);
    context.fillRect(lineX - 4, top + GOAL.mouth - 4, 8, 8);
    context.fillRect(Math.min(netX, lineX) - 2, top - 4, GOAL.depth + 4, 5);
  }

  function drawPlayers(state) {
    const controlled = state.players[state.controlled];
    for (const p of state.players) {
      drawShadow(p.x + 2, p.y + 13, 18, 7);
    }
    for (const p of state.players) {
      const team = TEAMS[p.team];
      const shirt = p.role === 'GK' ? team.gk : team.shirt;
      if (p === controlled) {
        context.strokeStyle = PALETTE.gold;
        context.lineWidth = 3;
        context.beginPath();
        context.arc(p.x, p.y, 20, 0, Math.PI * 2);
        context.stroke();
        // A marker above the player you control.
        context.fillStyle = PALETTE.gold;
        context.beginPath();
        context.moveTo(p.x, p.y - 30);
        context.lineTo(p.x - 7, p.y - 40);
        context.lineTo(p.x + 7, p.y - 40);
        context.closePath();
        context.fill();
      }
      context.fillStyle = shirt;
      context.beginPath();
      context.arc(p.x, p.y, 15, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = team.trim;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(p.x, p.y, 15, 0, Math.PI * 2);
      context.stroke();
      // Facing tick: a short nose in the direction the player looks.
      context.strokeStyle = 'rgba(255,255,255,0.85)';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(p.x + p.faceX * 12, p.y + p.faceY * 12);
      context.lineTo(p.x + p.faceX * 19, p.y + p.faceY * 19);
      context.stroke();
      context.textBaseline = 'middle';
      text(String(p.num), p.x, p.y + 1, 13, '#ffffff', 'center', '800');
      if (p === controlled) {
        text(p.name, p.x, p.y - 46, 14, PALETTE.gold, 'center', '700');
      }
    }
  }

  function drawBallTrail(ball) {
    if (ball.owner !== -1) return;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed <= 260) return;
    const intensity = Math.min(1, (speed - 260) / 470);
    const steps = 5;
    for (let i = steps; i >= 1; i -= 1) {
      const back = i * 0.013;
      const tx = ball.x - ball.vx * back;
      const gy = ball.y - ball.vy * back;
      if (tx < PITCH.left - GOAL.depth || tx > PITCH.right + GOAL.depth || gy < PITCH.top || gy > PITCH.bottom) continue;
      const tz = Math.max(0, ball.z - ball.vz * back);
      const ty = gy - tz * 0.9;
      const tScale = 1 + tz / 260;
      const frac = 1 - i / (steps + 1);
      context.save();
      context.globalAlpha = intensity * 0.26 * frac;
      context.fillStyle = PALETTE.ball;
      context.beginPath();
      context.arc(tx, ty, BALL.radius * tScale * (0.55 + 0.35 * frac), 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
  }

  function drawBall(state) {
    const ball = state.ball;
    const lift = ball.z;
    const scale = 1 + lift / 260;
    // Shadow stays on the ground; the ball rises and grows with the shot.
    const hFactor = Math.min(1, lift / 220);
    drawShadow(
      ball.x + 1,
      ball.y + 6,
      13 * (1 - hFactor * 0.35),
      5.5 * (1 - hFactor * 0.35),
      1 - hFactor * 0.45,
    );
    drawBallTrail(ball);
    const by = ball.y - lift * 0.9;
    context.fillStyle = PALETTE.ball;
    context.beginPath();
    context.arc(ball.x, by, BALL.radius * scale, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = 'rgba(0,0,0,0.45)';
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(ball.x, by, BALL.radius * scale, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = '#2b2b2b';
    context.beginPath();
    context.arc(ball.x, by, 2.6 * scale, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.arc(ball.x - 4.5 * scale, by - 3 * scale, 1.6 * scale, 0, Math.PI * 2);
    context.arc(ball.x + 4.5 * scale, by + 3.5 * scale, 1.6 * scale, 0, Math.PI * 2);
    context.fill();
  }

  function drawConfetti(state) {
    for (const c of state.confetti) {
      context.save();
      context.globalAlpha = Math.min(1, Math.max(0, c.life / 0.45));
      context.translate(c.x, c.y);
      context.rotate(c.rot);
      context.fillStyle = c.colour;
      context.fillRect(-c.size / 2, -c.size / 4, c.size, c.size / 2);
      context.restore();
    }
  }

  function drawScoreboard(state) {
    const width = 460;
    const height = 62;
    const x = (FIELD.width - width) / 2;
    const y = 10;
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, width, height, 10);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    roundRect(x, y, width, height, 10);
    context.stroke();
    context.textBaseline = 'middle';
    text(TEAMS[0].name, x + 18, y + 22, 19, TEAMS[0].shirt, 'left', '800');
    text(TEAMS[1].name, x + width - 18, y + 22, 19, TEAMS[1].shirt, 'right', '800');
    text(scoreLabel(`${state.scoreHome} - ${state.scoreAway}`), FIELD.width / 2, y + 22, 26, PALETTE.text, 'center', '800');
    text(clockLabel(formatClock(state.clock)), FIELD.width / 2, y + 48, 16, PALETTE.muted, 'center', '700');
  }

  function drawStamina(state) {
    const p = state.players[state.controlled];
    const x = 24;
    const y = FIELD.height - 52;
    const width = 230;
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, width, 40, 8);
    context.fill();
    context.textBaseline = 'middle';
    text(staminaLabel(`${p.name} #${p.num}`), x + 12, y + 13, 14, PALETTE.text, 'left', '700');
    text(p.tired ? 'TIRED' : `${Math.round(p.stamina)}%`, x + width - 12, y + 13, 13, p.tired ? PALETTE.staminaLow : PALETTE.muted, 'right', '700');
    context.fillStyle = 'rgba(255,255,255,0.15)';
    roundRect(x + 12, y + 25, width - 24, 8, 4);
    context.fill();
    context.fillStyle = p.stamina < 30 ? PALETTE.staminaLow : PALETTE.stamina;
    const fill = Math.max(0, (width - 24) * (p.stamina / 100));
    if (fill > 0) {
      roundRect(x + 12, y + 25, fill, 8, 4);
      context.fill();
    }
  }

  function drawHints() {
    const hint = 'WASD / arrows move · Space shoot · X pass · Shift sprint · Tab switch · P pause · Click: shoot / run';
    context.font = `14px ${FONT}`;
    const width = context.measureText(hint).width;
    const x = FIELD.width - 24 - width - 32;
    const y = FIELD.height - 52;
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, width + 32, 40, 8);
    context.fill();
    context.textBaseline = 'middle';
    text(hint, x + 16, y + 20, 14, PALETTE.muted, 'left');
  }

  function drawGoalBanner(state) {
    if (state.phase !== PHASE_GOAL) return;
    const progress = 1 - state.phaseTimer / 2.4;
    const pop = 1 + 0.25 * Math.sin(Math.min(1, progress * 3) * Math.PI);
    const alpha = Math.max(0, Math.min(1, progress * 12, state.phaseTimer / 0.9));
    context.save();
    context.globalAlpha = alpha;
    context.save();
    context.translate(FIELD.width / 2, 296);
    context.scale(pop, pop);
    context.textBaseline = 'middle';
    text('GOL!', 0, 5, 104, 'rgba(20,16,32,0.75)', 'center', '900');
    text('GOL!', 0, 0, 104, PALETTE.gold, 'center', '900');
    context.restore();
    context.textBaseline = 'middle';
    text(
      state.lastScorer === 'home' ? 'MERAH SENJA scores!' : 'BIRU PANTAI scores!',
      FIELD.width / 2,
      368,
      28,
      PALETTE.text,
      'center',
      '800',
    );
    context.restore();
  }

  function drawPanel(title, lines, prompt, centerY = FIELD.height / 2) {
    const width = 620;
    const lineHeight = 32;
    const height = 150 + lines.length * lineHeight + 66;
    const x = (FIELD.width - width) / 2;
    const y = centerY - height / 2;
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, width, height, 14);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    roundRect(x, y, width, height, 14);
    context.stroke();
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 74, 46, PALETTE.gold, 'center', '900');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + 128 + index * lineHeight, 20, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 34, 22, PALETTE.gold, 'center', '700');
  }

  function drawControlsPanel(y) {
    const width = 620;
    const height = 108;
    const x = (FIELD.width - width) / 2;
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, width, height, 12);
    context.fill();
    context.strokeStyle = 'rgba(255,209,102,0.6)';
    context.lineWidth = 1.5;
    roundRect(x, y, width, height, 12);
    context.stroke();
    context.textBaseline = 'middle';
    text('CONTROLS', FIELD.width / 2, y + 21, 13, PALETTE.gold, 'center', '800');
    const colWidth = 112;
    const gap = 8;
    const startX = x + (width - (TITLE_CONTROLS.length * colWidth + (TITLE_CONTROLS.length - 1) * gap)) / 2;
    for (let i = 0; i < TITLE_CONTROLS.length; i += 1) {
      const [label, keys] = TITLE_CONTROLS[i];
      const colX = startX + i * (colWidth + gap);
      const midX = colX + colWidth / 2;
      context.fillStyle = 'rgba(255,255,255,0.08)';
      roundRect(colX + 3, y + 37, colWidth - 6, 28, 6);
      context.fill();
      context.strokeStyle = 'rgba(255,209,102,0.45)';
      context.lineWidth = 1;
      roundRect(colX + 3, y + 37, colWidth - 6, 28, 6);
      context.stroke();
      text(keys, midX, y + 51, 12, PALETTE.text, 'center', '700');
      text(label, midX, y + 84, 14, PALETTE.muted, 'center', '600');
    }
  }

  function drawTitle(state, best) {
    const lines = [
      '5-a-side street soccer at dusk. One half, 120 seconds.',
      'Outscore BIRU PANTAI before the clock runs out.',
      best > 0 ? bestLabel(`${best} goal${best === 1 ? '' : 's'}`) : 'No goals yet — make the first one count.',
    ];
    drawPanel('SEPAK SENJA', lines, 'Press Space or click to kick off', 266);
    drawControlsPanel(440);
  }

  function drawOver(state, best) {
    const won = state.scoreHome > state.scoreAway;
    const drawn = state.scoreHome === state.scoreAway;
    const result = won ? 'MERAH SENJA WIN!' : drawn ? 'A DRAW AT DUSK' : 'BIRU PANTAI WIN';
    const lines = [
      result,
      `${TEAMS[0].name} ${state.scoreHome} - ${state.scoreAway} ${TEAMS[1].name}`,
      `Shots: ${state.shotsHome} - ${state.shotsAway}`,
      '',
      best > 0 ? bestLabel(`${best} goal${best === 1 ? '' : 's'}`) : 'No goals yet.',
    ];
    drawPanel('FULL TIME', lines, 'Press Space or click to play again');
  }

  /** Paint one frame: the dusk, the pitch, the players, then the HUD or a panel. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    // A small shake while the crowd roars.
    if (state.shake > 0.2) {
      context.translate(state.shake * Math.sin(state.elapsed * 51) * 0.6, state.shake * Math.cos(state.elapsed * 47) * 0.6);
    }
    drawSky(state);
    drawPitch();
    drawGoal(1);
    drawGoal(-1);
    drawPlayers(state);
    drawBall(state);
    drawConfetti(state);
    drawHoardings();
    drawGoalBanner(state);
    if (screen !== SCREEN_TITLE) drawScoreboard(state);
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) {
      drawStamina(state);
      drawHints();
    }
    if (screen === SCREEN_TITLE) drawTitle(state, best);
    else if (screen === SCREEN_PAUSED) drawPanel('PAUSED', ['The dusk will wait for you.'], 'Press P to resume');
    else if (screen === SCREEN_OVER) drawOver(state, best);
  }

  /** Convert a client-pixel click to playfield coordinates. */
  function toField(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const px = (clientX - rect.left) * (canvas.width / rect.width);
    const py = (clientY - rect.top) * (canvas.height / rect.height);
    return { x: (px - view.x) / view.scale, y: (py - view.y) / view.scale };
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toField };
}
