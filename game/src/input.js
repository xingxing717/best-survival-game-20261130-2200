// Keyboard and pointer input. Held keys give a movement vector; one-shot
// presses (swing, eat, build, pause, confirm) are queued as flags and taken
// once by the loop, so a press between two frames is never lost and never
// counted twice. The pointer gives a field position and a click: in build
// mode the click places, otherwise it works the nearest node in reach.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const GATHER_KEYS = new Set(['KeyE']);
const SWING_KEYS = new Set(['Space']);
const EAT_KEYS = new Set(['KeyQ']);
const CONFIRM_KEYS = new Set(['Enter']);
const PAUSE_KEYS = new Set(['KeyP', 'Escape']);
const MUTE_KEYS = new Set(['KeyM']);
const BUILD_KEYS = { Digit1: 'campfire', Digit2: 'shelter', Digit3: 'spikes' };

export function createInput(canvas, toField) {
  const held = { up: false, down: false, left: false, right: false, gather: false };
  let swing = false;
  let eat = false;
  let actions = 0;
  let buildKind = null;
  let buildAt = null;
  let clickAt = null;
  const mouse = { x: 0, y: 0, inside: false };

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) held.up = true;
    else if (DOWN.has(event.code)) held.down = true;
    else if (LEFT.has(event.code)) held.left = true;
    else if (RIGHT.has(event.code)) held.right = true;
    else if (GATHER_KEYS.has(event.code)) held.gather = true;
    else if (SWING_KEYS.has(event.code)) {
      if (!event.repeat) {
        swing = true;
        // Space also starts the game from a panel, like Enter and click.
        actions |= ACTION_CONFIRM;
      }
    } else if (EAT_KEYS.has(event.code)) {
      if (!event.repeat) eat = true;
    } else if (CONFIRM_KEYS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE_KEYS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (MUTE_KEYS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else if (BUILD_KEYS[event.code]) {
      buildKind = buildKind === BUILD_KEYS[event.code] ? null : BUILD_KEYS[event.code];
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) held.up = false;
    else if (DOWN.has(event.code)) held.down = false;
    else if (LEFT.has(event.code)) held.left = false;
    else if (RIGHT.has(event.code)) held.right = false;
    else if (GATHER_KEYS.has(event.code)) held.gather = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    held.up = false;
    held.down = false;
    held.left = false;
    held.right = false;
    held.gather = false;
  });
  canvas.addEventListener('pointermove', (event) => {
    const p = toField(event.clientX, event.clientY);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.inside = true;
  });
  canvas.addEventListener('pointerleave', () => {
    mouse.inside = false;
  });
  canvas.addEventListener('pointerdown', (event) => {
    const p = toField(event.clientX, event.clientY);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.inside = true;
    if (buildKind) buildAt = { x: p.x, y: p.y };
    else clickAt = { x: p.x, y: p.y };
    actions |= ACTION_CONFIRM;
  });

  return {
    /** The movement vector for this step, -1..1 on each axis. */
    move() {
      return {
        x: (held.right ? 1 : 0) - (held.left ? 1 : 0),
        y: (held.down ? 1 : 0) - (held.up ? 1 : 0),
      };
    },
    gatherHeld() {
      return held.gather;
    },
    /** One-shot presses since the last call; also carries the build click. */
    take() {
      const taken = {
        swing,
        eat,
        actions,
        buildKind,
        buildAt,
        clickAt,
      };
      swing = false;
      eat = false;
      actions = 0;
      buildAt = null;
      clickAt = null;
      return taken;
    },
    /** The build mode the player picked (1/2/3), or null. */
    buildMode() {
      return buildKind;
    },
    setBuildMode(kind) {
      buildKind = kind;
    },
    cancelBuild() {
      buildKind = null;
    },
    mouse() {
      return mouse;
    },
  };
}
