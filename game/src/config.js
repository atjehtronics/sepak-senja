// Sepak Senja — every tuning number, team and colour in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule below depends on the screen size. A 5-a-side street match
// at dusk: two teams, futsal boards (the ball bounces, never leaves), one
// 120-second half that can end in a win, a draw or a loss.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** One half, in seconds: the clock counts down and the match ends at 0:00. */
export const MATCH_SECONDS = 120;

/** The pitch: boards all round, goals on the left and right ends. */
export const PITCH = {
  left: 70,
  top: 158,
  right: 1210,
  bottom: 652,
};
/** The centre spot of the pitch, worked out from the pitch above. */
export const CENTRE = { x: (PITCH.left + PITCH.right) / 2, y: (PITCH.top + PITCH.bottom) / 2 };

/** A goal mouth: how tall it is, how deep the net runs, and how high the ball may be to count. */
export const GOAL = { mouth: 150, depth: 30, crossbar: 70 };

/** The two teams. Home defends the left goal and attacks right; away the reverse. */
export const TEAMS = [
  {
    name: 'MERAH SENJA',
    short: 'MSJ',
    shirt: '#e63946',
    trim: '#ffffff',
    shorts: '#f8f4ec',
    socks: '#e63946',
    gk: '#ffd60a',
    attack: 1,
  },
  {
    name: 'BIRU PANTAI',
    short: 'BPN',
    shirt: '#0aa5a5',
    trim: '#ffffff',
    shorts: '#f8f4ec',
    socks: '#0aa5a5',
    gk: '#ff7b00',
    attack: -1,
  },
];

/** Player numbers by role, and the names the scoreboard and stamina bar show. */
export const SQUAD = [
  { role: 'GK', num: 1, name: 'Bima' },
  { role: 'DF', num: 2, name: 'Raka' },
  { role: 'DF', num: 3, name: 'Dimas' },
  { role: 'MF', num: 7, name: 'Fajar' },
  { role: 'FW', num: 9, name: 'Arka' },
];
export const SQUAD_AWAY = [
  { role: 'GK', num: 1, name: 'Gilang' },
  { role: 'DF', num: 4, name: 'Reno' },
  { role: 'DF', num: 5, name: 'Bayu' },
  { role: 'MF', num: 8, name: 'Tegar' },
  { role: 'FW', num: 11, name: 'Nara' },
];

export const PLAYER = {
  radius: 15,
  walkSpeed: 215,
  sprintSpeed: 305,
  /** How much of full speed a player keeps while dribbling. */
  dribbleFactor: 0.88,
  /** How fast the AI chases a loose ball or presses the carrier. */
  chaseSpeed: 250,
  /** A goalkeeper's burst when diving at a shot. */
  diveSpeed: 470,
  staminaMax: 100,
  staminaDrain: 24,
  staminaRegen: 13,
  /** Sprint is locked out until stamina climbs back past this. */
  staminaRecover: 25,
};

export const BALL = {
  radius: 9,
  /** Rolling friction: velocity falls by this factor every second on the ground. */
  rollFriction: 1.05,
  airFriction: 0.25,
  gravity: 1400,
  /** A ball slower than this on the ground stops dead. */
  stopSpeed: 12,
};

export const SHOOT = {
  power: 730,
  /** How high a full-power shot climbs, in the same units as the pitch. */
  rise: 300,
  /** A shot only counts as a shot inside this distance of the goal. */
  range: 300,
  /** The share of shots that fly wide of the post altogether. */
  wideChance: 0.18,
};

export const PASS = {
  minPower: 380,
  maxPower: 620,
  /** A pass pops the ball a little so it clears feet. */
  rise: 70,
};

/** How close an opponent must get to try a tackle, and how often one can pay off. */
export const TACKLE = { reach: 26, chance: 0.5, cooldown: 0.9, missCooldown: 0.5 };

/** How close a player must be to trap a loose ball, and how high it may be. */
export const TRAP = { reach: 26, maxHeight: 30, maxSpeed: 760 };

export const PALETTE = {
  backdrop: '#171021',
  skyTop: '#2b1a4e',
  skyMid: '#7a2e5d',
  skyLow: '#e2603c',
  sun: '#ffb347',
  stand: '#241a33',
  standRoof: '#1a1226',
  pitchA: '#3f9e4d',
  pitchB: '#379144',
  line: 'rgba(255,255,255,0.9)',
  board: '#20242e',
  boardText: '#ffd166',
  ball: '#f8f4ec',
  shadow: 'rgba(0,0,0,0.35)',
  panel: 'rgba(20,16,32,0.92)',
  panelEdge: '#ffd166',
  text: '#f8f4ec',
  muted: '#c9b8d6',
  gold: '#ffd166',
  home: '#e63946',
  away: '#0aa5a5',
  stamina: '#7ee081',
  staminaLow: '#ff5d5d',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'sepak-senja.best';
