// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between four screens: title,
// play, paused and full time. On the title screen a demo match plays itself
// behind the panel.
//
// ?seed=N fixes the match. ?shot=start|play|goal|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.

import { BEST_KEY, STEP, TEAMS } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_BOARD, EVENT_FULLTIME, EVENT_GOAL_AWAY, EVENT_GOAL_HOME, EVENT_KICK, EVENT_SAVE, EVENT_WHISTLE } from './world.js';
import { autopilot } from './ai.js';
import { ACTION_CONFIRM, ACTION_PASS, ACTION_PAUSE, ACTION_SHOOT, ACTION_SWITCH, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const random = createRandom(seed);
const world = createWorld(random);
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world, random);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each goal.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    audio.unlock();
    audio.click();
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce(`Playing. ${TEAMS[0].name} against ${TEAMS[1].name}, two minutes.`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.scoreHome > best) {
      best = world.state.scoreHome;
      saveBest(best);
    }
    announce(
      `Full time. ${TEAMS[0].name} ${world.state.scoreHome}, ${TEAMS[1].name} ${world.state.scoreAway}. Best ${best} goals.`,
    );
  }

  function handleEvents(events) {
    if (events & EVENT_GOAL_HOME) {
      audio.cheer();
      announce(`Goal! ${TEAMS[0].name} ${world.state.scoreHome}, ${TEAMS[1].name} ${world.state.scoreAway}.`);
    } else if (events & EVENT_GOAL_AWAY) {
      audio.cheer();
      announce(`Goal for ${TEAMS[1].name}. ${TEAMS[0].name} ${world.state.scoreHome}, ${TEAMS[1].name} ${world.state.scoreAway}.`);
    }
    if (events & EVENT_FULLTIME) {
      audio.whistle(true);
      endGame();
    } else if (events & EVENT_WHISTLE) {
      audio.whistle(false);
    }
    if (events & EVENT_KICK) audio.kick(0.9);
    if (events & EVENT_BOARD) audio.board();
    if (events & EVENT_SAVE) audio.board();
  }

  /** Read this frame's input into one control object; one-shot presses fire once. */
  function buildControl() {
    const actions = input.takeActions();
    const move = input.move();
    const clickClient = input.takeClick();
    return {
      actions,
      control: {
        mx: move.x,
        my: move.y,
        sprint: input.sprint(),
        shoot: Boolean(actions & ACTION_SHOOT),
        pass: Boolean(actions & ACTION_PASS),
        switchPlayer: Boolean(actions & ACTION_SWITCH),
        click: clickClient ? renderer.toField(clickClient.x, clickClient.y) : null,
      },
    };
  }

  function handleActions(actions) {
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step(control, demo) {
    const events = world.step(STEP, control, demo);
    handleEvents(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const { actions, control } = buildControl();
    handleActions(actions);
    if (screen === SCREEN_TITLE) {
      while (accumulator >= STEP) {
        step(autopilot(world.state, random), true);
        accumulator -= STEP;
      }
    } else if (screen === SCREEN_PLAY) {
      let first = true;
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        // One-shot presses ride the first step only; steering stays live.
        step(
          first ? control : { ...control, shoot: false, pass: false, switchPlayer: false, click: null },
          false,
        );
        first = false;
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Sepak Senja. Press Space or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
