// Emberlight: every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to
// the window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** One full day, then one full night, in seconds of play. */
export const DAY_LEN = 75;
export const NIGHT_LEN = 60;
/** Survive this many nights; dawn after the last one is the win. */
export const NIGHTS_TO_WIN = 3;

export const PLAYER = {
  radius: 16,
  speed: 178,
  maxHp: 100,
  maxHunger: 100,
  /** Hunger lost per second while awake. */
  hungerDrain: 1.0,
  /** Hunger restored by eating one food. */
  eatAmount: 35,
  /** Health lost per second while starving (hunger at zero). */
  starveDrain: 3,
  /** Health regained per second beside a lit campfire. */
  fireHeal: 1.5,
  /** Health regained per second beside a shelter. */
  shelterHeal: 2.5,
  axeRange: 68,
  /** Half-angle of the axe swing, in radians. */
  axeArc: 1.05,
  axeDamage: 15,
  axeCooldown: 0.45,
  /** Seconds of invulnerability after a wolf bite. */
  invulnerable: 0.9,
};

export const GATHER = {
  /** How close the player must stand to a node to work it. */
  range: 82,
  /** Seconds of chopping/mining/picking per yield. */
  channel: 0.8,
};

export const NODE = {
  tree: { charges: 3, wood: 3, stone: 0, food: 0, radius: 26 },
  rock: { charges: 2, wood: 0, stone: 2, food: 0, radius: 24 },
  bush: { charges: 2, wood: 0, stone: 0, food: 2, radius: 22 },
};

export const COST = {
  campfire: { wood: 3, stone: 2, food: 0 },
  shelter: { wood: 5, stone: 1, food: 0 },
  spikes: { wood: 2, stone: 0, food: 0 },
};

export const STRUCTURE = {
  /** Wolves will not step inside a campfire's light. */
  campfireLight: 185,
  campfireRadius: 22,
  shelterRadius: 26,
  shelterRest: 150,
  spikesRadius: 20,
  spikesDamage: 25,
  spikesTriggers: 2,
  /** A structure must be this far from the player to be placed. */
  placeRange: 320,
  /** Structures and nodes must be at least this far apart. */
  placeClear: 46,
};

export const WOLF = {
  hp: 30,
  speed: 152,
  bite: 8,
  biteCooldown: 1.0,
  radius: 15,
  /** How far from a campfire a circling wolf holds. */
  circleRadius: 140,
};

/** Wolves that arrive at nightfall, one count per night. */
export const WOLVES_PER_NIGHT = [2, 3, 4];

/** What sprouts at each dawn, keeping the vale stocked. */
export const DAWN_SPROUT = { tree: 2, rock: 1, bush: 1 };

/** Opening stock of the vale. */
export const OPENING_NODES = { tree: 7, rock: 4, bush: 4 };

export const PALETTE = {
  backdrop: '#0b0e1a',
  skyDay: '#8ec9ee',
  skyDawn: '#f2b27a',
  skyDusk: '#e07a5f',
  skyNight: '#0d1230',
  grassDay: '#69a84f',
  grassDusk: '#4d7a3c',
  grassNight: '#1e3a24',
  clearing: '#b89a68',
  clearingNight: '#6a5a3e',
  trunk: '#6b4a2f',
  pine: '#2e6b34',
  pineNight: '#14351e',
  rock: '#8d9299',
  rockNight: '#3c4046',
  berry: '#c94f5e',
  player: '#e8b64c',
  cloak: '#3f6fb5',
  wolf: '#7a7f8a',
  wolfNight: '#565b66',
  fire: '#ff9a3c',
  fireCore: '#ffd23c',
  panel: '#141a2b',
  panelEdge: '#2c3550',
  text: '#f2f0e6',
  muted: '#aab2c5',
  hp: '#e5534b',
  hunger: '#f2c94c',
  danger: '#ff6b5e',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'emberlight.best';
