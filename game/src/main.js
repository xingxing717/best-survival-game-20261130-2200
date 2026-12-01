// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between five screens:
// title, play, paused, win and dead.
//
// ?seed=N fixes the vale. ?shot=start|day|night|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot. ?auto=1 lets the autopilot play,
// ?fast=N runs the simulation N times faster: both are test hooks, and the
// live game never uses them.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  createWorld, EVENT_BUILD, EVENT_DEAD, EVENT_DAWN, EVENT_EAT,
  EVENT_GATHER, EVENT_HIT, EVENT_NIGHT, EVENT_SWING, EVENT_WIN,
  EVENT_WOLF_DIE,
} from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import {
  createRenderer, SCREEN_DEAD, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE,
  SCREEN_WIN,
} from './render.js';
import { createSound } from './sound.js';
import { autopilot, stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const auto = params.get('auto') === '1';
const fastParam = Number.parseFloat(params.get('fast') ?? '1');
const fast = Number.isFinite(fastParam) && fastParam > 0 ? Math.min(fastParam, 16) : 1;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const sound = createSound();

function readBest() {
  try {
    const raw = JSON.parse(window.localStorage.getItem(BEST_KEY) ?? 'null');
    if (raw && typeof raw.days === 'number') return raw;
    return { days: 0, wolves: 0 };
  } catch {
    return { days: 0, wolves: 0 };
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, JSON.stringify(value));
  } catch {
    // Storage can be off (private windows): the best result then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  window.__shotState = {
    screen: scene.screen, day: world.state.day, phase: world.state.phase,
    time: Math.round(world.state.time * 100) / 100,
  };
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, {});
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, (x, y) => renderer.toField(x, y));
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    input.cancelBuild();
    accumulator = 0;
    screen = SCREEN_PLAY;
    sound.unlock();
    announce('Playing. Survive three nights.');
  }

  function endGame(won) {
    screen = won ? SCREEN_WIN : SCREEN_DEAD;
    const days = won ? 3 : world.state.day - 1;
    if (days > best.days || (days === best.days && world.state.stats.wolves > best.wolves)) {
      best = { days, wolves: world.state.stats.wolves };
      saveBest(best);
    }
    if (won) {
      sound.win();
      announce(`You survived three nights. ${world.state.stats.wolves} wolves beaten.`);
    } else {
      sound.lose();
      announce(`You fell on day ${world.state.day}.`);
    }
  }

  function playEvents(events) {
    if (events & EVENT_GATHER) sound.chop();
    if (events & EVENT_EAT) sound.eat();
    if (events & EVENT_BUILD) sound.build();
    if (events & EVENT_SWING) sound.swing();
    if (events & EVENT_HIT) {
      sound.hurt();
      announce(`A wolf bit you. Health ${Math.ceil(world.state.player.hp)}.`);
    }
    if (events & EVENT_WOLF_DIE) sound.wolfDie();
    if (events & EVENT_NIGHT) {
      sound.nightfall();
      announce(`Night ${world.state.day}. Wolves are coming.`);
    }
    if (events & EVENT_DAWN) {
      sound.dawn();
      announce(`Dawn of day ${world.state.day}.`);
    }
    if (events & EVENT_WIN) endGame(true);
    else if (events & EVENT_DEAD) endGame(false);
  }

  const ZERO_INPUT = { mx: 0, my: 0, gather: false, swing: false, eat: false, build: false, buildKind: null, bx: 0, by: 0 };

  function step(stepInput) {
    if (screen === SCREEN_TITLE) {
      // The title's backdrop: the vale idles, nothing can hurt the player yet.
      world.step(STEP, ZERO_INPUT, true);
      return;
    }
    const events = world.step(STEP, stepInput);
    playEvents(events);
  }

  /** One step's input from the live keys and pointer; `taken` is the frame's one-shot flags. */
  function liveInput(taken) {
    const move = input.move();
    let gather = input.gatherHeld();
    let build = false;
    let buildKind = null;
    let bx = 0;
    let by = 0;
    let swing = false;
    let eat = false;
    if (taken) {
      swing = taken.swing;
      eat = taken.eat;
      // A click on a node in reach works it, like holding E.
      if (taken.clickAt) {
        const node = world.nearestNode(taken.clickAt.x, taken.clickAt.y, 44);
        if (node && world.nearestNode(world.state.player.x, world.state.player.y, 82) === node) gather = true;
      }
      if (taken.buildAt !== null && taken.buildKind !== null) {
        build = true;
        buildKind = taken.buildKind;
        bx = taken.buildAt.x;
        by = taken.buildAt.y;
      }
    }
    return { mx: move.x, my: move.y, gather, swing, eat, build, buildKind, bx, by };
  }

  function handleActions(taken) {
    if (taken.actions & ACTION_MUTE) {
      sound.setMuted(!sound.isMuted());
      announce(sound.isMuted() ? 'Muted.' : 'Sound on.');
    }
    if (taken.actions & ACTION_CONFIRM) {
      sound.unlock();
      if (screen === SCREEN_TITLE || screen === SCREEN_WIN || screen === SCREEN_DEAD) startGame();
      else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    }
    if (taken.actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME) * fast;
    last = now;
    // One-shot flags are taken once per frame, so a press is never lost and
    // never counted twice however many fixed steps this frame runs.
    const taken = auto ? null : input.take();
    if (taken) handleActions(taken);
    else if (auto && screen === SCREEN_TITLE) startGame();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      let first = true;
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        if (auto) step(autopilot(world));
        else if (screen === SCREEN_TITLE) step(ZERO_INPUT);
        else step(first ? liveInput(taken) : liveInput(null));
        first = false;
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    const state = world.state;
    const mouse = input.mouse();
    const near = world.nearestNode(state.player.x, state.player.y, 82);
    renderer.draw(state, screen, best, {
      buildKind: input.buildMode(),
      mouse,
      nearNode: near ? near.kind : null,
      canPlaceHere: input.buildMode() && mouse.inside
        ? world.canPlace(input.buildMode(), mouse.x, mouse.y) : false,
    });
    if (!window.__gameReady) window.__gameReady = true;
  }

  // Leaving the tab pauses a running game rather than letting wolves hunt unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // Test hooks: the state the screenshot and playthrough drivers read.
  window.__debug = {
    state() {
      const s = world.state;
      return {
        screen, day: s.day, phase: s.phase, time: Math.round(s.time * 10) / 10,
        hp: Math.round(s.player.hp), hunger: Math.round(s.player.hunger),
        wood: s.inv.wood, stone: s.inv.stone, food: s.inv.food,
        wolves: s.wolves.length, wolvesTonight: s.wolvesTonight,
        over: s.over, stats: { ...s.stats },
        structures: s.structures.map((st) => st.kind),
      };
    },
    world,
  };

  announce('Emberlight. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
