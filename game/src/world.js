// The game's rules and state, with no drawing and no browser in it: the
// players, the ball, futsal boards, goals, the 120-second clock, kickoffs,
// stamina, tackling, trapping and player switching. step() advances one fixed
// step and returns what happened as bit flags, so the caller can react (sounds,
// announcements) without the world knowing about screens or sound. The only
// randomness comes from the seeded generator handed to createWorld, so the
// same seed always plays the same match.

import {
  BALL,
  CENTRE,
  GOAL,
  MATCH_SECONDS,
  PASS,
  PITCH,
  PLAYER,
  SHOOT,
  SQUAD,
  SQUAD_AWAY,
  TACKLE,
  TEAMS,
  TRAP,
} from './config.js';
import { decideAi } from './ai.js';

export const EVENT_GOAL_HOME = 1;
export const EVENT_GOAL_AWAY = 2;
export const EVENT_FULLTIME = 4;
export const EVENT_KICK = 8;
export const EVENT_WHISTLE = 16;
export const EVENT_BOARD = 32;
export const EVENT_SAVE = 64;

export const PHASE_KICKOFF = 'kickoff';
export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_OVER = 'over';

/** Where a role lines up, for a team attacking in `direction` (+1 right, -1 left). */
function formationSpot(team, slot) {
  const dir = TEAMS[team].attack;
  const cy = CENTRE.y;
  const spots = [
    { x: PITCH.left + 46, y: cy },
    { x: PITCH.left + 210, y: cy - 125 },
    { x: PITCH.left + 210, y: cy + 125 },
    { x: CENTRE.x - 150, y: cy },
    { x: CENTRE.x + 170, y: cy },
  ];
  const spot = spots[slot];
  if (dir === 1) return { x: spot.x, y: spot.y };
  return { x: PITCH.right - (spot.x - PITCH.left), y: PITCH.top + (PITCH.bottom - spot.y) };
}

function makePlayer(team, slot) {
  const sheet = team === 0 ? SQUAD[slot] : SQUAD_AWAY[slot];
  const spot = formationSpot(team, slot);
  return {
    team,
    slot,
    role: sheet.role,
    num: sheet.num,
    name: sheet.name,
    x: spot.x,
    y: spot.y,
    vx: 0,
    vy: 0,
    faceX: TEAMS[team].attack,
    faceY: 0,
    homeX: spot.x,
    homeY: spot.y,
    stamina: PLAYER.staminaMax,
    tired: false,
    tackleCd: 0,
    kickCd: 0,
    moving: false,
  };
}

export function createWorld(random) {
  const players = [];
  for (let team = 0; team < 2; team += 1) {
    for (let slot = 0; slot < 5; slot += 1) players.push(makePlayer(team, slot));
  }
  const ball = { x: CENTRE.x, y: CENTRE.y, z: 0, vx: 0, vy: 0, vz: 0, owner: -1 };
  const state = {
    players,
    ball,
    scoreHome: 0,
    scoreAway: 0,
    shotsHome: 0,
    shotsAway: 0,
    clock: MATCH_SECONDS,
    phase: PHASE_KICKOFF,
    phaseTimer: 1,
    controlled: 4,
    moveTarget: null,
    kickoffTeam: 0,
    lastScorer: null,
    elapsed: 0,
    goalFlash: 0,
    shake: 0,
    crowd: 0.3,
    confetti: [],
  };

  /** The home player nearest a point, for switching control after a kick. */
  function nearestHomeToPoint(x, y, excludeGk) {
    let best = -1;
    let bestDist = Infinity;
    for (let i = 0; i < 5; i += 1) {
      const p = players[i];
      if (excludeGk && p.role === 'GK') continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }

  function nearestHomeToBall(excludeGk) {
    return nearestHomeToPoint(ball.x, ball.y, excludeGk);
  }

  function placeForKickoff(team) {
    for (const p of players) {
      const spot = formationSpot(p.team, p.slot);
      p.x = spot.x;
      p.y = spot.y;
      p.vx = 0;
      p.vy = 0;
      p.faceX = TEAMS[p.team].attack;
      p.faceY = 0;
      p.tackleCd = 0;
      p.kickCd = 0;
      p.stamina = PLAYER.staminaMax;
      p.tired = false;
    }
    // The kickoff taker stands beside the ball at the centre spot.
    const taker = players[team * 5 + 4];
    taker.x = CENTRE.x - TEAMS[team].attack * 26;
    taker.y = CENTRE.y;
    ball.x = CENTRE.x;
    ball.y = CENTRE.y;
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.owner = team * 5 + 4;
    state.moveTarget = null;
    state.controlled = team === 0 ? ball.owner : nearestHomeToBall(false);
    state.phase = PHASE_KICKOFF;
    state.phaseTimer = 1;
  }

  function reset() {
    state.scoreHome = 0;
    state.scoreAway = 0;
    state.shotsHome = 0;
    state.shotsAway = 0;
    state.clock = MATCH_SECONDS;
    state.elapsed = 0;
    state.lastScorer = null;
    state.goalFlash = 0;
    state.shake = 0;
    state.crowd = 0.3;
    state.confetti.length = 0;
    state.kickoffTeam = 0;
    placeForKickoff(0);
  }

  function goalMouthY() {
    return { low: CENTRE.y - GOAL.mouth / 2, high: CENTRE.y + GOAL.mouth / 2 };
  }

  function spawnConfetti(team) {
    const colours = ['#ffd166', '#e63946', '#0aa5a5', '#f8f4ec', '#ff7b00'];
    const mouth = goalMouthY();
    const x = team === 0 ? PITCH.right - 20 : PITCH.left + 20;
    for (let i = 0; i < 46; i += 1) {
      state.confetti.push({
        x: x + (random() - 0.5) * 60,
        y: mouth.low + random() * GOAL.mouth,
        vx: (random() - 0.5) * 260 + (team === 0 ? -120 : 120),
        vy: -60 - random() * 220,
        rot: random() * Math.PI * 2,
        spin: (random() - 0.5) * 12,
        size: 4 + random() * 5,
        colour: colours[Math.floor(random() * colours.length)],
        life: 1.6 + random() * 0.8,
      });
    }
  }

  function onGoal(team) {
    if (team === 0) state.scoreHome += 1;
    else state.scoreAway += 1;
    state.lastScorer = team === 0 ? 'home' : 'away';
    state.phase = PHASE_GOAL;
    state.phaseTimer = 2.4;
    state.goalFlash = 1;
    state.shake = 14;
    state.crowd = 1;
    spawnConfetti(team);
    // The conceding team kicks off next.
    state.kickoffTeam = 1 - team;
  }

  /** Boot the ball from `player` toward (tx, ty) with the given power and lift. */
  function kickBall(player, tx, ty, power, rise) {
    const dx = tx - ball.x;
    const dy = ty - ball.y;
    const len = Math.hypot(dx, dy) || 1;
    ball.owner = -1;
    ball.vx = (dx / len) * power;
    ball.vy = (dy / len) * power;
    ball.vz = rise;
    player.kickCd = 0.35;
    player.faceX = dx / len;
    player.faceY = dy / len;
    // Control follows the ball: the home player nearest where it is heading.
    state.controlled = nearestHomeToPoint(ball.x + ball.vx * 0.4, ball.y + ball.vy * 0.4, true);
  }

  function shootAtGoal(player, aimY) {
    const goalX = TEAMS[player.team].attack === 1 ? PITCH.right : PITCH.left;
    // Not every shot is on target: some fly wide of the post and rattle a board.
    if (random() < SHOOT.wideChance) {
      const side = random() < 0.5 ? -1 : 1;
      aimY = CENTRE.y + side * (GOAL.mouth / 2 + 22 + random() * 42);
    }
    if (player.team === 0) state.shotsHome += 1;
    else state.shotsAway += 1;
    kickBall(player, goalX, aimY, SHOOT.power, SHOOT.rise * (0.7 + random() * 0.4));
  }

  /** Pass to the teammate best placed in the direction the carrier is moving. */
  function passBall(player, moveX, moveY) {
    let best = -1;
    let bestScore = -Infinity;
    for (let i = player.team * 5; i < player.team * 5 + 5; i += 1) {
      if (i === players.indexOf(player)) continue;
      const mate = players[i];
      const dx = mate.x - player.x;
      const dy = mate.y - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 30) continue;
      // Prefer a teammate ahead of the carrier, in the move direction, and forward.
      const forward = (dx * TEAMS[player.team].attack) / dist;
      const along = moveX === 0 && moveY === 0 ? 0 : (dx * moveX + dy * moveY) / dist;
      const score = forward * 1.2 + along * 0.8 - dist / 900 + (mate.role === 'FW' ? 0.25 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best === -1) return false;
    const mate = players[best];
    const dist = Math.hypot(mate.x - player.x, mate.y - player.y);
    const power = Math.min(PASS.maxPower, Math.max(PASS.minPower, dist * 0.9 + 220));
    // Lead the receiver a touch so the pass arrives at their feet.
    kickBall(player, mate.x + mate.vx * 0.25, mate.y + mate.vy * 0.25, power, PASS.rise);
    return true;
  }

  function movePlayer(player, tx, ty, speed, dt) {
    const dx = tx - player.x;
    const dy = ty - player.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) {
      player.vx = 0;
      player.vy = 0;
      player.moving = false;
      return;
    }
    const step = Math.min(dist, speed * dt);
    player.vx = (dx / dist) * speed;
    player.vy = (dy / dist) * speed;
    player.x += (dx / dist) * step;
    player.y += (dy / dist) * step;
    player.faceX = dx / dist;
    player.faceY = dy / dist;
    player.moving = true;
  }

  function steerPlayer(player, mx, my, sprint, dt) {
    const hasBall = ball.owner === players.indexOf(player);
    let speed = sprint && !player.tired && player.stamina > 0 ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
    if (hasBall) speed *= PLAYER.dribbleFactor;
    player.x += mx * speed * dt;
    player.y += my * speed * dt;
    if (mx !== 0 || my !== 0) {
      player.faceX = mx;
      player.faceY = my;
      player.moving = true;
      player.vx = mx * speed;
      player.vy = my * speed;
    } else {
      player.moving = false;
      player.vx = 0;
      player.vy = 0;
    }
    // Sprinting drains stamina; anything else recovers it.
    if (sprint && player.moving && !player.tired && player.stamina > 0) {
      player.stamina = Math.max(0, player.stamina - PLAYER.staminaDrain * dt);
      if (player.stamina === 0) player.tired = true;
    } else {
      player.stamina = Math.min(PLAYER.staminaMax, player.stamina + PLAYER.staminaRegen * dt);
      if (player.tired && player.stamina > PLAYER.staminaRecover) player.tired = false;
    }
  }

  function updateBall(dt) {
    if (ball.owner !== -1) {
      const owner = players[ball.owner];
      ball.x = owner.x + owner.faceX * 22;
      ball.y = owner.y + owner.faceY * 22;
      ball.z = 0;
      ball.vx = 0;
      ball.vy = 0;
      ball.vz = 0;
      return 0;
    }
    let events = 0;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.z += ball.vz * dt;
    ball.vz -= BALL.gravity * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      if (Math.abs(ball.vz) > 120) ball.vz = -ball.vz * 0.45;
      else ball.vz = 0;
      const damp = Math.exp(-BALL.rollFriction * dt);
      ball.vx *= damp;
      ball.vy *= damp;
      if (Math.hypot(ball.vx, ball.vy) < BALL.stopSpeed) {
        ball.vx = 0;
        ball.vy = 0;
      }
    } else {
      const damp = Math.exp(-BALL.airFriction * dt);
      ball.vx *= damp;
      ball.vy *= damp;
    }

    const mouth = goalMouthY();
    const inMouth = ball.y > mouth.low && ball.y < mouth.high;
    if (state.phase === PHASE_GOAL) {
      // The ball stays inside the net it just entered: it rattles there and
      // never bounces back out onto the pitch mid-celebration. The test uses
      // the ball's edge, so a ball drifting back across the line still counts
      // as in the net and stays clamped there.
      const inLeftNet = ball.x - BALL.radius < PITCH.left && inMouth;
      const inRightNet = ball.x + BALL.radius > PITCH.right && inMouth;
      if (inLeftNet || inRightNet) {
        ball.vx *= Math.exp(-4 * dt);
        ball.vy *= Math.exp(-4 * dt);
        if (inLeftNet) {
          ball.x = Math.min(PITCH.left, Math.max(PITCH.left - GOAL.depth + BALL.radius, ball.x));
          if (ball.x <= PITCH.left - GOAL.depth + BALL.radius) ball.vx = Math.abs(ball.vx) * 0.3;
        } else {
          ball.x = Math.max(PITCH.right, Math.min(PITCH.right + GOAL.depth - BALL.radius, ball.x));
          if (ball.x >= PITCH.right + GOAL.depth - BALL.radius) ball.vx = -Math.abs(ball.vx) * 0.3;
        }
        // Keep the ball inside the mouth's height too, so it cannot slip out
        // over the top of the net while the crowd is still celebrating.
        if (ball.y < mouth.low + BALL.radius) {
          ball.y = mouth.low + BALL.radius;
          ball.vy = Math.abs(ball.vy) * 0.3;
        } else if (ball.y > mouth.high - BALL.radius) {
          ball.y = mouth.high - BALL.radius;
          ball.vy = -Math.abs(ball.vy) * 0.3;
        }
      }
    } else if (ball.z < GOAL.crossbar) {
      if (ball.x - BALL.radius <= PITCH.left && inMouth) {
        onGoal(1);
        return EVENT_GOAL_AWAY;
      }
      if (ball.x + BALL.radius >= PITCH.right && inMouth) {
        onGoal(0);
        return EVENT_GOAL_HOME;
      }
    }
    // Boards: the ball bounces everywhere except through an open goal mouth.
    // During a goal celebration the net holds the ball, so no board bounce there.
    if (ball.x - BALL.radius < PITCH.left) {
      if (inMouth && ball.z >= GOAL.crossbar) {
        ball.x = PITCH.left + BALL.radius;
        ball.vx = Math.abs(ball.vx) * 0.35;
      } else if (!inMouth) {
        ball.x = PITCH.left + BALL.radius;
        ball.vx = Math.abs(ball.vx) * 0.55;
        events |= EVENT_BOARD;
      }
    } else if (ball.x + BALL.radius > PITCH.right) {
      if (inMouth && ball.z >= GOAL.crossbar) {
        ball.x = PITCH.right - BALL.radius;
        ball.vx = -Math.abs(ball.vx) * 0.35;
      } else if (!inMouth) {
        ball.x = PITCH.right - BALL.radius;
        ball.vx = -Math.abs(ball.vx) * 0.55;
        events |= EVENT_BOARD;
      }
    }
    if (ball.y - BALL.radius < PITCH.top) {
      ball.y = PITCH.top + BALL.radius;
      ball.vy = Math.abs(ball.vy) * 0.55;
      events |= EVENT_BOARD;
    } else if (ball.y + BALL.radius > PITCH.bottom) {
      ball.y = PITCH.bottom - BALL.radius;
      ball.vy = -Math.abs(ball.vy) * 0.55;
      events |= EVENT_BOARD;
    }
    return events;
  }

  /** Trap a loose ball, or let a goalkeeper parry a shot too hot to hold. */
  function tryTrap() {
    if (ball.owner !== -1 || state.phase !== PHASE_PLAY) return 0;
    const speed = Math.hypot(ball.vx, ball.vy);
    let best = -1;
    let bestDist = Infinity;
    for (let i = 0; i < players.length; i += 1) {
      const p = players[i];
      if (p.kickCd > 0) continue;
      const reach = p.role === 'GK' ? TRAP.reach + 12 : TRAP.reach;
      const d = Math.hypot(p.x - ball.x, p.y - ball.y);
      if (d < reach && d < bestDist && ball.z < TRAP.maxHeight) {
        bestDist = d;
        best = i;
      }
    }
    if (best === -1) return 0;
    const keeper = players[best];
    if (keeper.role === 'GK' && speed >= TRAP.maxSpeed) {
      // A parry: the ball spills loose, away from the goal, with a pop of height.
      ball.vx = -ball.vx * 0.3 + (random() - 0.5) * 320;
      ball.vy = ball.vy * 0.3 + (random() - 0.5) * 320;
      ball.vz = 130;
      keeper.kickCd = 0.5;
      state.controlled = nearestHomeToBall(true);
      return EVENT_SAVE;
    }
    if (speed >= TRAP.maxSpeed) return 0;
    ball.owner = best;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.z = 0;
    if (players[best].team === 0) state.controlled = best;
    return 0;
  }

  function tryTackles() {
    if (ball.owner === -1 || state.phase !== PHASE_PLAY) return;
    const owner = players[ball.owner];
    for (let i = 0; i < players.length; i += 1) {
      const p = players[i];
      if (p.team === owner.team || p.tackleCd > 0) continue;
      const d = Math.hypot(p.x - owner.x, p.y - owner.y);
      if (d > TACKLE.reach) continue;
      if (random() < TACKLE.chance) {
        // The ball pops loose away from the tackler.
        const angle = Math.atan2(owner.y - p.y, owner.x - p.x) + (random() - 0.5) * 1.2;
        ball.owner = -1;
        ball.vx = Math.cos(angle) * 210;
        ball.vy = Math.sin(angle) * 210;
        ball.vz = 70;
        owner.kickCd = 0.3;
        p.tackleCd = TACKLE.cooldown;
        state.controlled = nearestHomeToBall(true);
      } else {
        p.tackleCd = TACKLE.missCooldown;
      }
    }
  }

  function separatePlayers() {
    for (let i = 0; i < players.length; i += 1) {
      for (let j = i + 1; j < players.length; j += 1) {
        const a = players[i];
        const b = players[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const min = PLAYER.radius * 2 - 2;
        if (dist === 0 || dist >= min) continue;
        const push = (min - dist) / 2;
        const nx = dx / dist;
        const ny = dy / dist;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }

  function clampPlayers() {
    for (const p of players) {
      p.x = Math.min(PITCH.right - PLAYER.radius, Math.max(PITCH.left + PLAYER.radius, p.x));
      p.y = Math.min(PITCH.bottom - PLAYER.radius, Math.max(PITCH.top + PLAYER.radius, p.y));
    }
  }

  function updateConfetti(dt) {
    for (let i = state.confetti.length - 1; i >= 0; i -= 1) {
      const c = state.confetti[i];
      c.vy += 320 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.spin * dt;
      c.life -= dt;
      if (c.life <= 0 || c.y > 720) state.confetti.splice(i, 1);
    }
  }

  /**
   * One fixed step. `control` steers the controlled player; every other player
   * is driven by the AI. With `demo` set (the title screen's backdrop match)
   * the clock never runs out: a finished demo half quietly restarts.
   */
  function step(dt, control, demo = false) {
    let events = 0;
    state.elapsed += dt;
    state.goalFlash = Math.max(0, state.goalFlash - dt * 0.5);
    state.shake = Math.max(0, state.shake - dt * 22);
    state.crowd = Math.max(0.25, state.crowd - dt * 0.18);
    for (const p of players) {
      if (p.tackleCd > 0) p.tackleCd -= dt;
      if (p.kickCd > 0) p.kickCd -= dt;
    }

    if (state.phase === PHASE_OVER) {
      updateConfetti(dt);
      return 0;
    }
    if (state.phase === PHASE_GOAL) {
      updateConfetti(dt);
      updateBall(dt);
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) placeForKickoff(state.kickoffTeam);
      return events;
    }
    if (state.phase === PHASE_KICKOFF) {
      state.phaseTimer -= dt;
      // Everyone shuffles to their spot; the controlled player may move too.
      const controlled = players[state.controlled];
      if (control) steerPlayer(controlled, control.mx, control.my, control.sprint, dt);
      for (let i = 0; i < players.length; i += 1) {
        if (i === state.controlled) continue;
        const p = players[i];
        movePlayer(p, p.homeX, p.homeY, PLAYER.walkSpeed * 0.8, dt);
      }
      clampPlayers();
      updateBall(dt);
      if (state.phaseTimer <= 0) {
        state.phase = PHASE_PLAY;
        events |= EVENT_WHISTLE;
      }
      return events;
    }

    // PHASE_PLAY
    if (!demo) {
      state.clock -= dt;
      if (state.clock <= 0) {
        state.clock = 0;
        state.phase = PHASE_OVER;
        return EVENT_FULLTIME | EVENT_WHISTLE;
      }
    } else if (state.clock < 5) {
      reset();
      return events;
    }

    const controlled = players[state.controlled];
    // Player switching: Tab cycles through the home team.
    if (control && control.switchPlayer) {
      state.controlled = (state.controlled + 1) % 5;
      state.moveTarget = null;
    }
    // A click is a shot toward that point with the ball, else a run order.
    if (control && control.click) {
      if (ball.owner === state.controlled) {
        const dist = Math.hypot(control.click.x - ball.x, control.click.y - ball.y);
        const power = Math.min(920, Math.max(520, dist * 1.4));
        kickBall(controlled, control.click.x, control.click.y, power, SHOOT.rise * (0.5 + Math.min(1, dist / 700) * 0.5));
        events |= EVENT_KICK;
        if (controlled.team === 0) state.shotsHome += 1;
        else state.shotsAway += 1;
      } else {
        state.moveTarget = { x: control.click.x, y: control.click.y };
      }
    }
    if (control && ball.owner === state.controlled) {
      if (control.shoot) {
        const aimY = CENTRE.y + (random() - 0.5) * (GOAL.mouth - 40);
        shootAtGoal(controlled, aimY);
        events |= EVENT_KICK;
      } else if (control.pass) {
        if (passBall(controlled, control.mx, control.my)) events |= EVENT_KICK;
      }
    }
    // Steer the controlled player: keys first, else a click run order.
    if (control) {
      if (control.mx !== 0 || control.my !== 0) {
        state.moveTarget = null;
        steerPlayer(controlled, control.mx, control.my, control.sprint, dt);
      } else if (state.moveTarget) {
        const d = Math.hypot(state.moveTarget.x - controlled.x, state.moveTarget.y - controlled.y);
        if (d < 14) state.moveTarget = null;
        else {
          movePlayer(controlled, state.moveTarget.x, state.moveTarget.y, PLAYER.walkSpeed, dt);
          controlled.stamina = Math.min(PLAYER.staminaMax, controlled.stamina + PLAYER.staminaRegen * dt);
        }
      } else {
        steerPlayer(controlled, 0, 0, false, dt);
      }
    }
    // The AI drives everyone else, including both goalkeepers.
    for (let i = 0; i < players.length; i += 1) {
      if (i === state.controlled) continue;
      const p = players[i];
      const decision = decideAi(state, p, dt, random);
      movePlayer(p, decision.tx, decision.ty, decision.speed, dt);
      if (decision.action === 'shoot') {
        shootAtGoal(p, decision.target.y);
        events |= EVENT_KICK;
      } else if (decision.action === 'pass') {
        if (passBall(p, p.faceX, p.faceY)) events |= EVENT_KICK;
      }
      // Sprinting AI drains stamina the same way.
      if (decision.speed > PLAYER.walkSpeed && p.moving) {
        p.stamina = Math.max(0, p.stamina - PLAYER.staminaDrain * dt);
        if (p.stamina === 0) p.tired = true;
      } else {
        p.stamina = Math.min(PLAYER.staminaMax, p.stamina + PLAYER.staminaRegen * dt);
        if (p.tired && p.stamina > PLAYER.staminaRecover) p.tired = false;
      }
    }

    events |= updateBall(dt);
    if (events & (EVENT_GOAL_HOME | EVENT_GOAL_AWAY)) return events;
    events |= tryTrap();
    tryTackles();
    separatePlayers();
    clampPlayers();
    updateConfetti(dt);
    return events;
  }

  reset();
  return { state, reset, step };
}
