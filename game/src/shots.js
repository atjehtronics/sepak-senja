// The screenshot scenes behind ?shot=start|play|goal|end. Each one plays the
// real rules forward from a fresh world for a fixed time, steered by the
// autopilot, so the frame is what a short game really looks like and the same
// seed always gives the same frame. The goal scene keeps playing until a goal
// goes in (or, failing that, stages a tap-in through the same goal rule) and
// stops inside the celebration; the end scene plays a whole half to full time.

import { CENTRE, PITCH, STEP } from './config.js';
import { autopilot } from './ai.js';
import { EVENT_GOAL_AWAY, EVENT_GOAL_HOME, PHASE_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 4;
const PLAY_SECONDS = 26;
const GOAL_LIMIT_SECONDS = 110;
const END_LIMIT_SECONDS = 220;

function stepWorld(world, random, demo) {
  return world.step(STEP, autopilot(world.state, random), demo);
}

/**
 * Set `world` to the named scene (start, play, goal or end; any other name is
 * start) and return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world, random) {
  world.reset();
  if (name !== 'play' && name !== 'goal' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) stepWorld(world, random, true);
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'play') {
    for (let index = 0; index < PLAY_SECONDS / STEP; index += 1) stepWorld(world, random, false);
    return { screen: SCREEN_PLAY, best: world.state.scoreHome };
  }
  if (name === 'end') {
    for (let index = 0; index < END_LIMIT_SECONDS / STEP; index += 1) {
      stepWorld(world, random, false);
      if (world.state.phase === PHASE_OVER) break;
    }
    return { screen: SCREEN_OVER, best: world.state.scoreHome };
  }
  // goal: play until a goal goes in, then hold the celebration frame.
  let scored = false;
  for (let index = 0; index < GOAL_LIMIT_SECONDS / STEP; index += 1) {
    const events = stepWorld(world, random, false);
    if (events & (EVENT_GOAL_HOME | EVENT_GOAL_AWAY)) {
      scored = true;
      break;
    }
    if (world.state.phase === PHASE_OVER) break;
  }
  if (!scored) {
    // A tap-in through the real goal rule: a loose ball hammered at the far
    // corner from close range, while the keeper is still getting across.
    const ball = world.state.ball;
    ball.owner = -1;
    ball.x = PITCH.right - 110;
    ball.y = CENTRE.y + 55;
    ball.z = 0;
    ball.vx = 660;
    ball.vy = -680;
    ball.vz = 30;
    for (let index = 0; index < 2 / STEP; index += 1) {
      const events = world.step(STEP, autopilot(world.state, random), false);
      if (events & (EVENT_GOAL_HOME | EVENT_GOAL_AWAY)) {
        scored = true;
        break;
      }
    }
  }
  // Linger inside the celebration: banner up, confetti falling.
  for (let index = 0; index < 0.8 / STEP; index += 1) stepWorld(world, random, false);
  void scored;
  return { screen: SCREEN_PLAY, best: world.state.scoreHome };
}
