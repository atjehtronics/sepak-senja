// The brains. decideAi steers one AI player each step: goalkeepers hold their
// line and dive at shots, outfielders press, mark, support and shoot. The
// autopilot steers the controlled player the same way a hurried human would,
// so the screenshot scenes and the title screen's demo match play the real
// rules forward instead of posing a frame. Nothing here draws or touches the
// browser; the only randomness is the seeded generator passed in.

import { CENTRE, GOAL, PITCH, PLAYER, SHOOT, TEAMS } from './config.js';

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

function ownGoalX(team) {
  return TEAMS[team].attack === 1 ? PITCH.left : PITCH.right;
}

function oppGoalX(team) {
  return TEAMS[team].attack === 1 ? PITCH.right : PITCH.left;
}

/** The nearest opponent to a point, and how far away they are. */
function nearestOpponent(state, team, x, y) {
  let best = null;
  let bestDist = Infinity;
  for (let i = (1 - team) * 5; i < (1 - team) * 5 + 5; i += 1) {
    const p = state.players[i];
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return { player: best, dist: bestDist };
}

/** The nearest teammate to a point (excluding `except`), and how far away they are. */
function nearestTeammate(state, team, x, y, except) {
  let best = null;
  let bestDist = Infinity;
  for (let i = team * 5; i < team * 5 + 5; i += 1) {
    const p = state.players[i];
    if (p === except) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return { player: best, dist: bestDist };
}

/** Where the goalkeeper stands: on the line, shading toward the ball. */
function keeperSpot(state, player) {
  const ball = state.ball;
  const gx = ownGoalX(player.team) + TEAMS[player.team].attack * 30;
  const y = CENTRE.y + (ball.y - CENTRE.y) * 0.6;
  return { x: gx, y: clamp(y, CENTRE.y - 62, CENTRE.y + 62) };
}

/**
 * One AI player's decision for this step: where to run, how fast, and whether
 * to shoot or pass. `state` is the world's state; `player` is the AI player.
 */
export function decideAi(state, player, dt, random) {
  void dt;
  const ball = state.ball;
  const team = player.team;
  const attack = TEAMS[team].attack;
  const goalX = oppGoalX(team);
  const myGoalX = ownGoalX(team);
  const carrier = ball.owner === -1 ? null : state.players[ball.owner];
  const weHaveIt = carrier !== null && carrier.team === team;
  const theyHaveIt = carrier !== null && carrier.team !== team;
  const tired = player.tired || player.stamina <= 0;
  const fast = tired ? PLAYER.walkSpeed : PLAYER.chaseSpeed;

  // --- Goalkeeper ---------------------------------------------------------
  if (player.role === 'GK') {
    // A loose ball flying at our goal: dive for where it crosses the line.
    if (ball.owner === -1 && ball.vx !== 0) {
      const headingHere = (myGoalX - ball.x) * ball.vx > 0;
      const close = Math.abs(ball.x - myGoalX) < 380;
      if (headingHere && close && ball.z < GOAL.crossbar + 40) {
        const time = (myGoalX - ball.x) / ball.vx;
        const crossY = clamp(ball.y + ball.vy * time, CENTRE.y - GOAL.mouth / 2, CENTRE.y + GOAL.mouth / 2);
        return { tx: myGoalX + attack * 12, ty: crossY, speed: PLAYER.diveSpeed, action: null, target: null };
      }
    }
    // A loose ball at our feet: come and claim it.
    if (ball.owner === -1) {
      const d = Math.hypot(ball.x - player.x, ball.y - player.y);
      if (d < 110) {
        return { tx: ball.x + ball.vx * 0.15, ty: ball.y + ball.vy * 0.15, speed: fast, action: null, target: null };
      }
    }
    const spot = keeperSpot(state, player);
    return { tx: spot.x, ty: spot.y, speed: PLAYER.walkSpeed, action: null, target: null };
  }

  // --- The carrier: dribble at goal, shoot in range, pass when pressed ----
  if (carrier === player) {
    const distGoal = Math.hypot(goalX - ball.x, CENTRE.y - ball.y);
    const central = Math.abs(ball.y - CENTRE.y) < 210;
    if (distGoal < SHOOT.range && central) {
      // Aim at the far corner from where the keeper stands.
      const keeper = state.players[(1 - team) * 5];
      const aimY = keeper.y > CENTRE.y ? CENTRE.y - 52 : CENTRE.y + 52;
      return { tx: ball.x, ty: ball.y, speed: 0, action: 'shoot', target: { x: goalX, y: aimY } };
    }
    const press = nearestOpponent(state, team, ball.x, ball.y);
    if (press.dist < 46 && random() < 0.06) {
      return { tx: ball.x, ty: ball.y, speed: 0, action: 'pass', target: null };
    }
    // Work the ball toward a central shooting lane; sprint only in space.
    const weave = Math.sin(state.elapsed * 2 + player.slot * 1.7) * 36;
    const speed = player.stamina > 45 && distGoal > 320 && press.dist > 80 && !tired ? PLAYER.sprintSpeed * 0.9 : PLAYER.walkSpeed;
    return {
      tx: goalX - attack * 110,
      ty: clamp(CENTRE.y + (ball.y - CENTRE.y) * 0.5 + weave, PITCH.top + 30, PITCH.bottom - 30),
      speed,
      action: null,
      target: null,
    };
  }

  // --- Our team has the ball: make runs, stay open ------------------------
  if (weHaveIt) {
    const forward = 130;
    const tx = clamp(player.homeX + attack * forward + (ball.x - player.homeX) * 0.2, PITCH.left + 30, PITCH.right - 30);
    const ty = clamp(player.homeY + (ball.y - player.homeY) * 0.25, PITCH.top + 30, PITCH.bottom - 30);
    return { tx, ty, speed: PLAYER.walkSpeed, action: null, target: null };
  }

  // --- They have the ball: the nearest presses, the rest go goal-side -----
  if (theyHaveIt) {
    // Two press when the ball is in our half, one when it is in theirs.
    const inOurHalf = attack === 1 ? ball.x < CENTRE.x : ball.x > CENTRE.x;
    const pressers = inOurHalf ? 2 : 1;
    const mates = [];
    for (let i = team * 5; i < team * 5 + 5; i += 1) {
      const p = state.players[i];
      mates.push({ player: p, dist: Math.hypot(p.x - carrier.x, p.y - carrier.y) });
    }
    mates.sort((a, b) => a.dist - b.dist);
    const isPresser = mates.slice(0, pressers).some((m) => m.player === player);
    if (isPresser) {
      return {
        tx: carrier.x + carrier.vx * 0.15,
        ty: carrier.y + carrier.vy * 0.15,
        speed: fast,
        action: null,
        target: null,
      };
    }
    const gx = myGoalX + attack * 90;
    const tx = player.homeX * 0.4 + (ball.x + gx) * 0.3;
    const ty = player.homeY * 0.4 + (ball.y + CENTRE.y) * 0.3;
    return {
      tx: clamp(tx, PITCH.left + 30, PITCH.right - 30),
      ty: clamp(ty, PITCH.top + 30, PITCH.bottom - 30),
      speed: PLAYER.walkSpeed,
      action: null,
      target: null,
    };
  }

  // --- Loose ball: the nearest chases, the rest hold shape ----------------
  const closest = nearestTeammate(state, team, ball.x + ball.vx * 0.2, ball.y + ball.vy * 0.2, null);
  if (closest.player === player) {
    const d = Math.hypot(ball.x - player.x, ball.y - player.y);
    return {
      tx: ball.x + ball.vx * 0.2,
      ty: ball.y + ball.vy * 0.2,
      speed: d > 200 && !tired ? PLAYER.sprintSpeed * 0.9 : fast,
      action: null,
      target: null,
    };
  }
  return {
    tx: clamp(player.homeX + (ball.x - player.homeX) * 0.25, PITCH.left + 30, PITCH.right - 30),
    ty: clamp(player.homeY + (ball.y - player.homeY) * 0.25, PITCH.top + 30, PITCH.bottom - 30),
    speed: PLAYER.walkSpeed,
    action: null,
    target: null,
  };
}

/**
 * Steer the controlled player like a hurried human: chase the ball, dribble
 * at goal, shoot in range, pass when pressed. Returns the control object the
 * world's step() takes.
 */
export function autopilot(state, random) {
  const controlled = state.players[state.controlled];
  const ball = state.ball;
  const goalX = PITCH.right;
  const carrier = ball.owner === -1 ? null : state.players[ball.owner];

  function toward(tx, ty, sprint) {
    const dx = tx - controlled.x;
    const dy = ty - controlled.y;
    const len = Math.hypot(dx, dy) || 1;
    return { mx: dx / len, my: dy / len, sprint, shoot: false, pass: false, switchPlayer: false, click: null };
  }

  if (carrier === controlled) {
    const distGoal = Math.hypot(goalX - ball.x, CENTRE.y - ball.y);
    if (distGoal < SHOOT.range && Math.abs(ball.y - CENTRE.y) < 230) {
      return { mx: 0, my: 0, sprint: false, shoot: true, pass: false, switchPlayer: false, click: null };
    }
    const press = nearestOpponent(state, 0, ball.x, ball.y);
    if (press.dist < 48 && random() < 0.05) {
      return { mx: 0, my: 0, sprint: false, shoot: false, pass: true, switchPlayer: false, click: null };
    }
    const weave = Math.sin(state.elapsed * 2.3 + controlled.slot) * 30;
    return toward(goalX - 110, CENTRE.y + (ball.y - CENTRE.y) * 0.5 + weave, controlled.stamina > 40 && distGoal > 320 && press.dist > 80);
  }
  if (carrier !== null && carrier.team === 0) {
    // A teammate has it: get open ahead of the ball.
    return toward(
      clamp(controlled.homeX + 150 + (ball.x - controlled.homeX) * 0.2, PITCH.left + 30, PITCH.right - 30),
      clamp(controlled.homeY + (ball.y - controlled.homeY) * 0.25, PITCH.top + 30, PITCH.bottom - 30),
      false,
    );
  }
  // Chase the ball, cutting off where it is going.
  const d = Math.hypot(ball.x - controlled.x, ball.y - controlled.y);
  return toward(ball.x + ball.vx * 0.25, ball.y + ball.vy * 0.25, d > 220 && controlled.stamina > 30);
}
