// The staged scenes behind ?shot=start|day|night|end. Each one plays the
// real rules forward from a fresh vale for a fixed stretch, steered by a
// simple autopilot (gather the nearest node, raise a campfire before dark,
// eat when hungry, stand in the firelight at night and swing at wolves), so
// the frame is what a real game looks like and the same seed always gives
// the same frame.
import { FIELD, GATHER, STEP, STRUCTURE } from './config.js';
import { SCREEN_DEAD, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';

const START_SECONDS = 40;
const DAY_SECONDS = 165;
const NIGHT_SECONDS = 250;
const END_LIMIT_SECONDS = 500;
const SAMPLE = STEP;

/** A spot near the player where a structure of `kind` fits, or null. */
function placement(world, kind, radius) {
  const state = world.state;
  const p = state.player;
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2;
    const x = p.x + Math.cos(angle) * radius;
    const y = p.y + Math.sin(angle) * radius;
    if (world.canPlace(kind, x, y)) return { x, y };
  }
  return null;
}

function hasStructure(state, kind) {
  return state.structures.some((s) => s.kind === kind);
}

function countStructure(state, kind) {
  let n = 0;
  for (const s of state.structures) if (s.kind === kind) n += 1;
  return n;
}

/** One step's input from the autopilot: the same shape live input makes. */
export function autopilot(world) {
  const state = world.state;
  const p = state.player;
  const input = { mx: 0, my: 0, gather: false, swing: false, eat: false, build: false, buildKind: null, bx: 0, by: 0 };
  if (state.over) return input;

  // Eat before hunger bites.
  if (p.hunger < 40 && state.inv.food > 0) input.eat = true;

  // A wolf in axe range: stand ground and swing; the swing turns toward it.
  // Never chase out of the firelight — that is how wanderers die.
  let threat = null;
  let threatDist = 110;
  for (const wolf of state.wolves) {
    const d = Math.hypot(wolf.x - p.x, wolf.y - p.y);
    if (d < threatDist) {
      threatDist = d;
      threat = wolf;
    }
  }
  if (threat) {
    input.swing = true;
    return input;
  }

  // Raise a campfire as soon as the wood and stone are in hand.
  if (!hasStructure(state, 'campfire') && state.inv.wood >= 3 && state.inv.stone >= 2) {
    const spot = placement(world, 'campfire', 80);
    if (spot) {
      input.build = true;
      input.buildKind = 'campfire';
      input.bx = spot.x;
      input.by = spot.y;
      return input;
    }
  }
  // Then a shelter, then a spike trap or two with spare wood.
  if (hasStructure(state, 'campfire') && !hasStructure(state, 'shelter')
    && state.inv.wood >= 5 && state.inv.stone >= 1) {
    const spot = placement(world, 'shelter', 110);
    if (spot) {
      input.build = true;
      input.buildKind = 'shelter';
      input.bx = spot.x;
      input.by = spot.y;
      return input;
    }
  }
  if (hasStructure(state, 'campfire') && countStructure(state, 'spikes') < 2
    && state.inv.wood >= 6 && state.phase === 'day') {
    const spot = placement(world, 'spikes', 150);
    if (spot) {
      input.build = true;
      input.buildKind = 'spikes';
      input.bx = spot.x;
      input.by = spot.y;
      return input;
    }
  }

  // At night, stand in the firelight and let the wolves come to the axe.
  if (state.phase === 'night') {
    const fire = state.structures.find((s) => s.kind === 'campfire');
    if (fire) {
      const d = Math.hypot(fire.x - p.x, fire.y - p.y);
      if (d > 60) {
        input.mx = (fire.x - p.x) / d;
        input.my = (fire.y - p.y) / d;
      }
      return input;
    }
    // No fire: fall back to the clearing and fight whatever closes in.
    const cx = FIELD.width / 2;
    const cy = FIELD.height / 2 + 60;
    const d = Math.hypot(cx - p.x, cy - p.y);
    if (d > 30) {
      input.mx = (cx - p.x) / d;
      input.my = (cy - p.y) / d;
    }
    return input;
  }

  // By day: work the nearest node with anything left on it.
  const node = world.nearestNode(p.x, p.y, 1e9);
  if (node) {
    const d = Math.hypot(node.x - p.x, node.y - p.y);
    if (d <= GATHER.range) {
      input.gather = true;
      return input;
    }
    input.mx = (node.x - p.x) / d;
    input.my = (node.y - p.y) / d;
    return input;
  }
  return input;
}

/**
 * Set `world` to the named scene (start, day, night or end) and return the
 * screen to draw over it and the best result to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'day' && name !== 'night' && name !== 'end') {
    for (let t = 0; t < START_SECONDS; t += SAMPLE) world.step(SAMPLE, { mx: 0, my: 0, gather: false, swing: false, eat: false, build: false, buildKind: null, bx: 0, by: 0 });
    return { screen: SCREEN_TITLE, best: { days: 0, wolves: 0 } };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : name === 'night' ? NIGHT_SECONDS : DAY_SECONDS;
  for (let t = 0; t < limit; t += SAMPLE) {
    world.step(SAMPLE, autopilot(world));
    if (world.state.over) break;
    if (name === 'night' && world.state.phase === 'night' && world.state.day === 2 && world.state.time > 10) break;
    if (name === 'day' && world.state.day === 2 && world.state.time > 25) break;
  }
  const over = world.state.over;
  return {
    screen: over === 'win' ? SCREEN_WIN : over === 'dead' ? SCREEN_DEAD : SCREEN_PLAY,
    best: { days: over === 'win' ? 3 : 0, wolves: world.state.stats.wolves },
  };
}
