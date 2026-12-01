// Emberlight's rules and state, with no drawing and no browser in it: the
// survivor, the vale's trees, rocks and berry bushes, the campfire, shelter
// and spike traps the player builds, the wolves that come at night, hunger
// and health, and the day/night cycle. step() advances one fixed step and
// returns what happened as bit flags, so the caller can react (sound, text)
// without the world knowing about screens or sound. Nothing here allocates
// after createWorld returns, except the short-lived float and particle lists
// the renderer reads.
import {
  COST, DAWN_SPROUT, DAY_LEN, FIELD, GATHER, NIGHTS_TO_WIN, NIGHT_LEN,
  NODE, OPENING_NODES, PLAYER, STRUCTURE, WOLF, WOLVES_PER_NIGHT,
} from './config.js';

export const KIND_TREE = 'tree';
export const KIND_ROCK = 'rock';
export const KIND_BUSH = 'bush';

export const EVENT_GATHER = 1;
export const EVENT_EAT = 2;
export const EVENT_BUILD = 4;
export const EVENT_SWING = 8;
export const EVENT_HIT = 16;
export const EVENT_WOLF_DIE = 32;
export const EVENT_DAWN = 64;
export const EVENT_NIGHT = 128;
export const EVENT_WIN = 256;
export const EVENT_DEAD = 512;
export const EVENT_SPIKE = 1024;

function dist(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function createWorld(random) {
  const player = {
    x: FIELD.width / 2, y: FIELD.height / 2 + 60,
    fx: 0, fy: -1, hp: PLAYER.maxHp, hunger: PLAYER.maxHunger,
    invulnerable: 0, axeCooldown: 0, gatherTime: 0, gatherNode: null,
  };
  const inv = { wood: 0, stone: 0, food: 1 };
  const nodes = [];
  const structures = [];
  const wolves = [];
  const floats = [];
  const particles = [];
  const stats = { wood: 0, stone: 0, food: 0, wolves: 0, built: 0 };
  const state = {
    player, inv, nodes, structures, wolves, floats, particles, stats,
    day: 1, phase: 'day', time: 0, over: null,
    wolvesTonight: 0, wolvesSlainTonight: 0,
  };

  function addFloat(x, y, text, color) {
    if (floats.length > 24) floats.shift();
    floats.push({ x, y, text, color, life: 1.2, maxLife: 1.2 });
  }

  function burst(x, y, color, count, speed) {
    for (let i = 0; i < count; i += 1) {
      if (particles.length > 160) return;
      const angle = random() * Math.PI * 2;
      const v = speed * (0.4 + random() * 0.8);
      particles.push({
        x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 30,
        life: 0.5 + random() * 0.4, maxLife: 0.9, color, size: 2 + random() * 3,
      });
    }
  }

  function clearOf(x, y, minGap) {
    for (const node of nodes) if (dist(x, y, node.x, node.y) < minGap) return false;
    for (const s of structures) if (dist(x, y, s.x, s.y) < minGap) return false;
    return true;
  }

  function scatter(kind, count) {
    let placed = 0;
    let tries = 0;
    while (placed < count && tries < 80) {
      tries += 1;
      const x = 60 + random() * (FIELD.width - 120);
      const y = 70 + random() * (FIELD.height - 150);
      if (dist(x, y, FIELD.width / 2, FIELD.height / 2 + 60) < 150) continue;
      if (!clearOf(x, y, 78)) continue;
      nodes.push({ kind, x, y, charges: NODE[kind].charges, maxCharges: NODE[kind].charges, sway: random() * Math.PI * 2 });
      placed += 1;
    }
  }

  function reset() {
    player.x = FIELD.width / 2;
    player.y = FIELD.height / 2 + 60;
    player.fx = 0;
    player.fy = -1;
    player.hp = PLAYER.maxHp;
    player.hunger = PLAYER.maxHunger;
    player.invulnerable = 0;
    player.axeCooldown = 0;
    player.gatherTime = 0;
    player.gatherNode = null;
    inv.wood = 0;
    inv.stone = 0;
    inv.food = 1;
    nodes.length = 0;
    structures.length = 0;
    wolves.length = 0;
    floats.length = 0;
    particles.length = 0;
    stats.wood = 0;
    stats.stone = 0;
    stats.food = 0;
    stats.wolves = 0;
    stats.built = 0;
    state.day = 1;
    state.phase = 'day';
    state.time = 0;
    state.over = null;
    state.wolvesTonight = 0;
    state.wolvesSlainTonight = 0;
    scatter(KIND_TREE, OPENING_NODES.tree);
    scatter(KIND_ROCK, OPENING_NODES.rock);
    scatter(KIND_BUSH, OPENING_NODES.bush);
  }

  function nearestNode(x, y, maxDist) {
    let best = null;
    let bestDist = maxDist;
    for (const node of nodes) {
      if (node.charges <= 0) continue;
      const d = dist(x, y, node.x, node.y);
      if (d < bestDist) {
        bestDist = d;
        best = node;
      }
    }
    return best;
  }

  function nearestFire(x, y) {
    let best = null;
    let bestDist = Infinity;
    for (const s of structures) {
      if (s.kind !== 'campfire') continue;
      const d = dist(x, y, s.x, s.y);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return { fire: best, distance: bestDist };
  }

  function nearShelter(x, y) {
    for (const s of structures) {
      if (s.kind === 'shelter' && dist(x, y, s.x, s.y) < STRUCTURE.shelterRest) return true;
    }
    return false;
  }

  /** Whether a structure of `kind` may be built at (x, y): in reach, on the field, clear of things. */
  function canPlace(kind, x, y) {
    if (dist(x, y, player.x, player.y) > STRUCTURE.placeRange) return false;
    if (x < 40 || x > FIELD.width - 40 || y < 50 || y > FIELD.height - 30) return false;
    if (!clearOf(x, y, STRUCTURE.placeClear)) return false;
    const cost = COST[kind];
    return inv.wood >= cost.wood && inv.stone >= cost.stone && inv.food >= cost.food;
  }

  function spawnWolves(count) {
    for (let i = 0; i < count; i += 1) {
      const side = Math.floor(random() * 4);
      let x = 0;
      let y = 0;
      if (side === 0) { x = -30; y = random() * FIELD.height; }
      else if (side === 1) { x = FIELD.width + 30; y = random() * FIELD.height; }
      else if (side === 2) { x = random() * FIELD.width; y = -30; }
      else { x = random() * FIELD.width; y = FIELD.height + 30; }
      wolves.push({ x, y, hp: WOLF.hp, biteCooldown: 0, mode: 'hunt', flash: 0, tx: 0, ty: 0 });
    }
    state.wolvesTonight = count;
    state.wolvesSlainTonight = 0;
  }

  function killWolf(wolf, index) {
    wolves.splice(index, 1);
    stats.wolves += 1;
    state.wolvesSlainTonight += 1;
    inv.food += 1;
    addFloat(wolf.x, wolf.y - 20, '+1 meat', '#f2c94c');
    burst(wolf.x, wolf.y, '#7a7f8a', 10, 120);
  }

  function startNight() {
    state.phase = 'night';
    state.time = 0;
    const nightIndex = Math.min(state.day - 1, WOLVES_PER_NIGHT.length - 1);
    spawnWolves(WOLVES_PER_NIGHT[nightIndex]);
  }

  function startDawn() {
    state.day += 1;
    state.phase = 'day';
    state.time = 0;
    for (const wolf of wolves) wolf.mode = 'flee';
    scatter(KIND_TREE, DAWN_SPROUT.tree);
    scatter(KIND_ROCK, DAWN_SPROUT.rock);
    scatter(KIND_BUSH, DAWN_SPROUT.bush);
    if (state.day > NIGHTS_TO_WIN) {
      state.over = 'win';
      return EVENT_DAWN | EVENT_WIN;
    }
    return EVENT_DAWN;
  }

  /** Floats rise and fade; particles fly and fall. Shared by the real step and the title backdrop. */
  function ageEffects(dt) {
    for (let i = floats.length - 1; i >= 0; i -= 1) {
      const f = floats[i];
      f.life -= dt;
      f.y -= 26 * dt;
      if (f.life <= 0) floats.splice(i, 1);
    }
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 60 * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
  }

  /**
   * One fixed step. `input` is { mx, my, gather, swing, eat, build, buildKind, bx, by }.
   * Movement is a -1..1 vector; the one-shot flags are true only on the step they fire.
   * With `harmless` set (the title screen's backdrop) the morning just loops:
   * nothing gathers, nothing hungers, nothing hunts.
   */
  function step(dt, input, harmless = false) {
    if (state.over) return 0;
    if (harmless) {
      state.time += dt;
      if (state.time >= DAY_LEN - 10) state.time = 8;
      ageEffects(dt);
      return 0;
    }
    let events = 0;
    state.time += dt;

    if (state.phase === 'day' && state.time >= DAY_LEN) {
      startNight();
      events |= EVENT_NIGHT;
    } else if (state.phase === 'night' && state.time >= NIGHT_LEN) {
      events |= startDawn();
      if (state.over) return events;
    }

    if (player.invulnerable > 0) player.invulnerable = Math.max(0, player.invulnerable - dt);
    if (player.axeCooldown > 0) player.axeCooldown = Math.max(0, player.axeCooldown - dt);

    // --- gathering: hold to work a nearby node ---
    const gathering = player.gatherNode !== null;
    if (!gathering && input.gather) {
      const node = nearestNode(player.x, player.y, GATHER.range);
      if (node) {
        player.gatherNode = node;
        player.gatherTime = 0;
      }
    }
    if (player.gatherNode !== null) {
      const node = player.gatherNode;
      if (!input.gather || node.charges <= 0 || dist(player.x, player.y, node.x, node.y) > GATHER.range + 12) {
        player.gatherNode = null;
        player.gatherTime = 0;
      } else {
        player.gatherTime += dt;
        player.fx = (node.x - player.x) / Math.max(1, dist(player.x, player.y, node.x, node.y));
        player.fy = (node.y - player.y) / Math.max(1, dist(player.x, player.y, node.x, node.y));
        if (player.gatherTime >= GATHER.channel) {
          node.charges -= 1;
          const spec = NODE[node.kind];
          inv.wood += spec.wood;
          inv.stone += spec.stone;
          inv.food += spec.food;
          stats.wood += spec.wood;
          stats.stone += spec.stone;
          stats.food += spec.food;
          const label = spec.wood ? `+${spec.wood} wood` : spec.stone ? `+${spec.stone} stone` : `+${spec.food} berries`;
          addFloat(node.x, node.y - 30, label, '#eef1f5');
          burst(node.x, node.y, node.kind === KIND_TREE ? '#2e6b34' : node.kind === KIND_ROCK ? '#8d9299' : '#c94f5e', 8, 90);
          player.gatherNode = null;
          player.gatherTime = 0;
          events |= EVENT_GATHER;
        }
      }
    }

    // --- movement (locked while working a node) ---
    let mx = input.mx;
    let my = input.my;
    if (player.gatherNode !== null) {
      mx = 0;
      my = 0;
    }
    const len = Math.sqrt(mx * mx + my * my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }
    if (mx !== 0 || my !== 0) {
      player.x = clamp(player.x + mx * PLAYER.speed * dt, 24, FIELD.width - 24);
      player.y = clamp(player.y + my * PLAYER.speed * dt, 44, FIELD.height - 24);
      player.fx = mx;
      player.fy = my;
    }

    // --- axe swing: the swing turns toward the nearest wolf in reach, so a
    // player standing their ground by the fire can still land it ---
    if (input.swing && player.axeCooldown <= 0) {
      player.axeCooldown = PLAYER.axeCooldown;
      events |= EVENT_SWING;
      let nearest = null;
      let nearestDist = PLAYER.axeRange + WOLF.radius;
      for (const wolf of wolves) {
        const d = dist(player.x, player.y, wolf.x, wolf.y);
        if (d < nearestDist) {
          nearestDist = d;
          nearest = wolf;
        }
      }
      if (nearest) {
        player.fx = (nearest.x - player.x) / Math.max(1, nearestDist);
        player.fy = (nearest.y - player.y) / Math.max(1, nearestDist);
      }
      for (let i = wolves.length - 1; i >= 0; i -= 1) {
        const wolf = wolves[i];
        const d = dist(player.x, player.y, wolf.x, wolf.y);
        if (d > PLAYER.axeRange + WOLF.radius) continue;
        const ang = Math.atan2(wolf.y - player.y, wolf.x - player.x);
        const facing = Math.atan2(player.fy, player.fx);
        let diff = Math.abs(ang - facing);
        if (diff > Math.PI) diff = Math.PI * 2 - diff;
        if (diff > PLAYER.axeArc) continue;
        wolf.hp -= PLAYER.axeDamage;
        wolf.flash = 0.18;
        const push = 130 / Math.max(1, d);
        wolf.x += (wolf.x - player.x) * push * 0.12;
        wolf.y += (wolf.y - player.y) * push * 0.12;
        burst(wolf.x, wolf.y, '#ffd23c', 6, 110);
        if (wolf.hp <= 0) {
          killWolf(wolf, i);
          events |= EVENT_WOLF_DIE;
        }
      }
    }

    // --- eating ---
    if (input.eat && inv.food > 0 && player.hunger < PLAYER.maxHunger) {
      inv.food -= 1;
      player.hunger = Math.min(PLAYER.maxHunger, player.hunger + PLAYER.eatAmount);
      addFloat(player.x, player.y - 34, `+${PLAYER.eatAmount} food`, '#f2c94c');
      events |= EVENT_EAT;
    }

    // --- building ---
    if (input.build && input.buildKind) {
      const kind = input.buildKind;
      if (canPlace(kind, input.bx, input.by)) {
        const cost = COST[kind];
        inv.wood -= cost.wood;
        inv.stone -= cost.stone;
        inv.food -= cost.food;
        const s = { kind, x: input.bx, y: input.by, flicker: random() * 10, triggersLeft: STRUCTURE.spikesTriggers };
        structures.push(s);
        stats.built += 1;
        addFloat(s.x, s.y - 30, kind === 'campfire' ? 'Campfire lit' : kind === 'shelter' ? 'Shelter raised' : 'Spikes set', '#ffd23c');
        burst(s.x, s.y, '#b89a68', 10, 80);
        events |= EVENT_BUILD;
      }
    }

    // --- hunger and health ---
    const sheltered = nearShelter(player.x, player.y);
    player.hunger = Math.max(0, player.hunger - PLAYER.hungerDrain * (sheltered ? 0.5 : 1) * dt);
    const nearFire = nearestFire(player.x, player.y);
    let heal = 0;
    if (nearFire.fire && nearFire.distance < STRUCTURE.campfireLight) heal += PLAYER.fireHeal;
    if (sheltered) heal += PLAYER.shelterHeal;
    if (heal > 0) player.hp = Math.min(PLAYER.maxHp, player.hp + heal * dt);
    if (player.hunger <= 0) player.hp -= PLAYER.starveDrain * dt;
    if (player.hp <= 0) {
      player.hp = 0;
      state.over = 'dead';
      return events | EVENT_DEAD;
    }

    // --- wolves ---
    for (let i = wolves.length - 1; i >= 0; i -= 1) {
      const wolf = wolves[i];
      if (wolf.flash > 0) wolf.flash = Math.max(0, wolf.flash - dt);
      if (wolf.biteCooldown > 0) wolf.biteCooldown = Math.max(0, wolf.biteCooldown - dt);
      if (wolf.mode === 'flee') {
        const cx = FIELD.width / 2;
        const cy = FIELD.height / 2;
        const dx = wolf.x - cx;
        const dy = wolf.y - cy;
        const d = Math.max(1, Math.sqrt(dx * dx + dy * dy));
        wolf.x += (dx / d) * WOLF.speed * 1.2 * dt;
        wolf.y += (dy / d) * WOLF.speed * 1.2 * dt;
        if (wolf.x < -50 || wolf.x > FIELD.width + 50 || wolf.y < -50 || wolf.y > FIELD.height + 50) wolves.splice(i, 1);
        continue;
      }
      const fire = nearestFire(player.x, player.y);
      const playerInLight = fire.fire !== null && fire.distance < STRUCTURE.campfireLight;
      const dPlayer = dist(wolf.x, wolf.y, player.x, player.y);
      if (playerInLight && fire.fire) {
        // Circle the fire's edge instead of charging through its light.
        const dx = wolf.x - fire.fire.x;
        const dy = wolf.y - fire.fire.y;
        const d = Math.max(1, Math.sqrt(dx * dx + dy * dy));
        const tangent = (wolf.tx === 0 && wolf.ty === 0) || random() < 0.002 ? (random() < 0.5 ? 1 : -1) : wolf.tx;
        wolf.tx = tangent;
        const radial = (WOLF.circleRadius - d) * 0.6;
        const vx = (-dy / d) * tangent + (dx / d) * (radial / WOLF.speed);
        const vy = (dx / d) * tangent + (dy / d) * (radial / WOLF.speed);
        const vlen = Math.max(0.001, Math.sqrt(vx * vx + vy * vy));
        wolf.x += (vx / vlen) * WOLF.speed * dt;
        wolf.y += (vy / vlen) * WOLF.speed * dt;
      } else {
        const dx = player.x - wolf.x;
        const dy = player.y - wolf.y;
        const d = Math.max(1, Math.sqrt(dx * dx + dy * dy));
        wolf.x += (dx / d) * WOLF.speed * dt;
        wolf.y += (dy / d) * WOLF.speed * dt;
      }
      // Spike traps.
      for (let s = structures.length - 1; s >= 0; s -= 1) {
        const st = structures[s];
        if (st.kind !== 'spikes') continue;
        if (dist(wolf.x, wolf.y, st.x, st.y) < STRUCTURE.spikesRadius + WOLF.radius) {
          wolf.hp -= STRUCTURE.spikesDamage;
          wolf.flash = 0.18;
          st.triggersLeft -= 1;
          if (st.triggersLeft <= 0) structures.splice(s, 1);
          const dx = wolf.x - st.x;
          const dy = wolf.y - st.y;
          const d = Math.max(1, Math.sqrt(dx * dx + dy * dy));
          wolf.x += (dx / d) * 26;
          wolf.y += (dy / d) * 26;
          burst(wolf.x, wolf.y, '#e5534b', 8, 120);
          events |= EVENT_SPIKE;
          if (wolf.hp <= 0) {
            killWolf(wolf, i);
            events |= EVENT_WOLF_DIE;
          }
          break;
        }
      }
      if (i >= wolves.length || wolves[i] !== wolf) continue;
      // Bite.
      if (dPlayer < PLAYER.radius + WOLF.radius + 6 && wolf.biteCooldown <= 0 && player.invulnerable <= 0) {
        player.hp -= WOLF.bite;
        player.invulnerable = PLAYER.invulnerable;
        wolf.biteCooldown = WOLF.biteCooldown;
        burst(player.x, player.y, '#e5534b', 8, 110);
        events |= EVENT_HIT;
        if (player.hp <= 0) {
          player.hp = 0;
          state.over = 'dead';
          return events | EVENT_DEAD;
        }
      }
    }
    // Keep wolves from stacking on each other.
    for (let a = 0; a < wolves.length; a += 1) {
      for (let b = a + 1; b < wolves.length; b += 1) {
        const wa = wolves[a];
        const wb = wolves[b];
        const d = dist(wa.x, wa.y, wb.x, wb.y);
        if (d > 0.01 && d < 30) {
          const push = (30 - d) / 2;
          const dx = (wa.x - wb.x) / d;
          const dy = (wa.y - wb.y) / d;
          wa.x += dx * push;
          wa.y += dy * push;
          wb.x -= dx * push;
          wb.y -= dy * push;
        }
      }
    }

    ageEffects(dt);

    return events;
  }

  reset();
  return { state, reset, step, canPlace, nearestNode, nearestFire };
}
