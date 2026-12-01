// Drawing only: the world's state and the current screen in, pixels out.
// The 1280x720 playfield is scaled to fit the window and centred, the
// margin filled with the backdrop colour. Everything is procedural canvas
// art — no images, no assets — and the light at night is a darkness layer
// with holes punched where the lantern and the campfire burn.
//
// Screens: title, play, paused, win, dead.
import {
  COST, DAY_LEN, FIELD, FONT, GATHER, NIGHTS_TO_WIN, NIGHT_LEN, PALETTE, PLAYER,
  STRUCTURE, WOLF,
} from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_WIN = 'win';
export const SCREEN_DEAD = 'dead';

const BAR_W = 220;

function hexRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

/** A colour as [r, g, b], whether it arrives as '#rrggbb' or 'rgb(r,g,b)'. */
function parseColor(color) {
  if (color.startsWith('#')) return hexRgb(color);
  const match = /rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/.exec(color);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : [0, 0, 0];
}

function mix(a, b, t) {
  const ca = parseColor(a);
  const cb = parseColor(b);
  const r = Math.round(ca[0] + (cb[0] - ca[0]) * t);
  const g = Math.round(ca[1] + (cb[1] - ca[1]) * t);
  const bl = Math.round(ca[2] + (cb[2] - ca[2]) * t);
  return `rgb(${r},${g},${bl})`;
}

/** A tiny fixed-seed random for the stars, so every run paints the same sky. */
function starField(count, seed) {
  let a = seed | 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const stars = [];
  for (let i = 0; i < count; i += 1) {
    stars.push({ x: next() * FIELD.width, y: next() * 300, r: 0.8 + next() * 1.6, tw: next() * Math.PI * 2 });
  }
  return stars;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const darkness = document.createElement('canvas');
  darkness.width = FIELD.width;
  darkness.height = FIELD.height;
  const darkCtx = darkness.getContext('2d');
  const view = { scale: 1, x: 0, y: 0, dpr: 1 };
  const stars = starField(90, 1234);

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    view.dpr = dpr;
    view.scale = Math.min(w / FIELD.width, h / FIELD.height);
    view.x = (w - FIELD.width * view.scale) / 2;
    view.y = (h - FIELD.height * view.scale) / 2;
  }

  /** Window (CSS) pixels to playfield pixels. */
  function toField(clientX, clientY) {
    return { x: (clientX - view.x) / view.scale, y: (clientY - view.y) / view.scale };
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align = 'left', baseline = 'alphabetic') {
    if (!fonts.has(size)) fonts.set(size, `bold ${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = baseline;
    context.fillText(value, x, y);
  }

  /** 0 = deep night, 1 = full day, from the world's clock. */
  function daylight(state) {
    if (state.phase === 'day') {
      const t = state.time / DAY_LEN;
      if (t < 0.15) return 0.55 + (t / 0.15) * 0.45;
      if (t > 0.8) return 1 - ((t - 0.8) / 0.2) * 0.45;
      return 1;
    }
    const t = state.time / NIGHT_LEN;
    if (t < 0.08) return 0.55 - (t / 0.08) * 0.55;
    if (t > 0.9) return (t - 0.9) / 0.1 * 0.55;
    return 0;
  }

  function skyColor(state) {
    const light = daylight(state);
    if (state.phase === 'day') {
      const t = state.time / DAY_LEN;
      if (t < 0.15) return mix(PALETTE.skyDawn, PALETTE.skyDay, t / 0.15);
      if (t > 0.8) return mix(PALETTE.skyDay, PALETTE.skyDusk, (t - 0.8) / 0.2);
      return PALETTE.skyDay;
    }
    const t = state.time / NIGHT_LEN;
    if (t < 0.08) return mix(PALETTE.skyDusk, PALETTE.skyNight, t / 0.08);
    if (t > 0.9) return mix(PALETTE.skyNight, PALETTE.skyDawn, (t - 0.9) / 0.1);
    return PALETTE.skyNight;
  }

  function grassColor(state) {
    const light = daylight(state);
    return mix(PALETTE.grassNight, mix(PALETTE.grassDusk, PALETTE.grassDay, Math.min(1, light * 1.4)), light);
  }

  function drawSky(state) {
    context.fillStyle = skyColor(state);
    context.fillRect(0, 0, FIELD.width, 400);
    const light = daylight(state);
    if (light < 0.6) {
      const alpha = Math.min(1, (0.6 - light) * 2.2);
      for (const s of stars) {
        context.globalAlpha = alpha * (0.5 + 0.5 * Math.sin(s.tw + state.time * 0.7));
        context.fillStyle = '#ffffff';
        context.beginPath();
        context.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        context.fill();
      }
      context.globalAlpha = 1;
    }
    // Sun by day, moon by night, riding an arc across the sky.
    const frac = state.phase === 'day' ? state.time / DAY_LEN : state.time / NIGHT_LEN;
    const ax = 120 + frac * (FIELD.width - 240);
    const ay = 210 - Math.sin(frac * Math.PI) * 150;
    if (state.phase === 'day') {
      context.fillStyle = '#ffd23c';
      context.beginPath();
      context.arc(ax, ay, 34, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = 'rgba(255, 210, 60, 0.25)';
      context.beginPath();
      context.arc(ax, ay, 52, 0, Math.PI * 2);
      context.fill();
    } else {
      context.fillStyle = '#e8e6da';
      context.beginPath();
      context.arc(ax, ay, 26, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#c9c7b8';
      context.beginPath();
      context.arc(ax - 8, ay - 6, 6, 0, Math.PI * 2);
      context.arc(ax + 7, ay + 8, 4, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawGround(state) {
    // The ground is the vale floor below the horizon; the sky owns the top.
    context.fillStyle = grassColor(state);
    context.fillRect(0, 400, FIELD.width, FIELD.height - 400);
    // The camp clearing at the spawn.
    const cx = FIELD.width / 2;
    const cy = FIELD.height / 2 + 60;
    context.fillStyle = daylight(state) > 0.5 ? PALETTE.clearing : PALETTE.clearingNight;
    context.beginPath();
    context.ellipse(cx, cy, 150, 104, 0, 0, Math.PI * 2);
    context.fill();
    // Grass tufts, seeded by position so they never move.
    context.strokeStyle = daylight(state) > 0.5 ? 'rgba(46, 107, 52, 0.7)' : 'rgba(20, 53, 30, 0.8)';
    context.lineWidth = 2;
    for (let i = 0; i < 90; i += 1) {
      const gx = ((i * 137.5) % FIELD.width) + 10;
      const gy = ((i * 89.3) % 620) + 60;
      if (Math.abs(gx - cx) < 140 && Math.abs(gy - cy) < 100) continue;
      context.beginPath();
      context.moveTo(gx, gy);
      context.lineTo(gx - 4, gy - 9);
      context.moveTo(gx + 3, gy);
      context.lineTo(gx + 6, gy - 8);
      context.stroke();
    }
  }

  function drawNode(node, state) {
    const light = daylight(state);
    const sway = Math.sin(node.sway + state.day * 1.7 + state.time * 1.4) * 2;
    if (node.kind === 'tree') {
      context.fillStyle = PALETTE.trunk;
      context.fillRect(node.x - 5, node.y - 6, 10, 26);
      context.fillStyle = light > 0.5 ? PALETTE.pine : PALETTE.pineNight;
      for (let tier = 0; tier < 3; tier += 1) {
        const w = 52 - tier * 13;
        const y = node.y - 4 - tier * 22;
        context.beginPath();
        context.moveTo(node.x + sway * (tier + 1) * 0.4 - w / 2, y);
        context.lineTo(node.x + sway * (tier + 1) * 0.4, y - 30);
        context.lineTo(node.x + sway * (tier + 1) * 0.4 + w / 2, y);
        context.closePath();
        context.fill();
      }
      if (node.charges <= 0) {
        // A stump where a felled pine stood.
        context.fillStyle = PALETTE.trunk;
        context.fillRect(node.x - 9, node.y - 4, 18, 12);
      }
    } else if (node.kind === 'rock') {
      context.fillStyle = light > 0.5 ? PALETTE.rock : PALETTE.rockNight;
      context.beginPath();
      context.moveTo(node.x - 24, node.y + 8);
      context.lineTo(node.x - 14, node.y - 16);
      context.lineTo(node.x + 6, node.y - 20);
      context.lineTo(node.x + 22, node.y + 2);
      context.lineTo(node.x + 12, node.y + 12);
      context.closePath();
      context.fill();
      context.fillStyle = 'rgba(255,255,255,0.18)';
      context.beginPath();
      context.moveTo(node.x - 14, node.y - 16);
      context.lineTo(node.x + 6, node.y - 20);
      context.lineTo(node.x + 2, node.y - 6);
      context.closePath();
      context.fill();
    } else {
      // Berry bush.
      context.fillStyle = light > 0.5 ? '#3f7d3a' : '#1d3d22';
      context.beginPath();
      context.arc(node.x - 12, node.y, 14, 0, Math.PI * 2);
      context.arc(node.x + 10, node.y - 4, 15, 0, Math.PI * 2);
      context.arc(node.x, node.y + 6, 13, 0, Math.PI * 2);
      context.fill();
      if (node.charges > 0) {
        context.fillStyle = PALETTE.berry;
        for (let b = 0; b < node.charges + 2; b += 1) {
          const bx = node.x - 16 + ((b * 13) % 32);
          const by = node.y - 8 + ((b * 7) % 14);
          context.beginPath();
          context.arc(bx, by, 3.5, 0, Math.PI * 2);
          context.fill();
        }
      }
    }
    // Remaining charges as small pips above a worked node.
    if (node.charges > 0 && node.charges < 3) {
      for (let p = 0; p < node.charges; p += 1) {
        context.fillStyle = '#ffffff';
        context.beginPath();
        context.arc(node.x - 10 + p * 10, node.y - 46, 3, 0, Math.PI * 2);
        context.fill();
      }
    }
  }

  function drawStructure(s, state) {
    const light = daylight(state);
    if (s.kind === 'campfire') {
      const flicker = Math.sin(s.flicker + state.time * 9) * 3 + Math.sin(s.flicker * 2 + state.time * 13) * 2;
      context.fillStyle = '#7a7f8a';
      for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2;
        context.beginPath();
        context.ellipse(s.x + Math.cos(a) * 14, s.y + Math.sin(a) * 8, 12, 5, a, 0, Math.PI * 2);
        context.fill();
      }
      context.fillStyle = '#3a3f4a';
      context.beginPath();
      context.ellipse(s.x, s.y, 20, 10, 0, 0, Math.PI * 2);
      context.fill();
      const flameH = 30 + flicker;
      context.fillStyle = PALETTE.fire;
      context.beginPath();
      context.moveTo(s.x - 12, s.y - 2);
      context.quadraticCurveTo(s.x - 8, s.y - flameH, s.x + flicker * 0.4, s.y - flameH - 8);
      context.quadraticCurveTo(s.x + 8, s.y - flameH, s.x + 12, s.y - 2);
      context.closePath();
      context.fill();
      context.fillStyle = PALETTE.fireCore;
      context.beginPath();
      context.moveTo(s.x - 6, s.y - 2);
      context.quadraticCurveTo(s.x - 3, s.y - flameH * 0.6, s.x, s.y - flameH * 0.6 - 4);
      context.quadraticCurveTo(s.x + 3, s.y - flameH * 0.6, s.x + 6, s.y - 2);
      context.closePath();
      context.fill();
    } else if (s.kind === 'shelter') {
      context.fillStyle = '#8a6b42';
      context.beginPath();
      context.moveTo(s.x - 34, s.y + 14);
      context.lineTo(s.x - 30, s.y - 22);
      context.lineTo(s.x + 30, s.y - 22);
      context.lineTo(s.x + 34, s.y + 14);
      context.closePath();
      context.fill();
      context.fillStyle = '#5d4630';
      context.beginPath();
      context.moveTo(s.x - 30, s.y - 22);
      context.lineTo(s.x, s.y - 40);
      context.lineTo(s.x + 30, s.y - 22);
      context.closePath();
      context.fill();
      context.fillStyle = '#3f6fb5';
      context.fillRect(s.x - 26, s.y - 18, 52, 30);
      context.fillStyle = '#ffd23c';
      context.beginPath();
      context.arc(s.x, s.y - 26, 4, 0, Math.PI * 2);
      context.fill();
    } else {
      // Spike trap: wooden stakes in the dirt.
      context.fillStyle = '#b89a68';
      context.beginPath();
      context.ellipse(s.x, s.y, STRUCTURE.spikesRadius + 4, 12, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#6b4a2f';
      for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2 + 0.4;
        const px = s.x + Math.cos(a) * 12;
        const py = s.y + Math.sin(a) * 6 - 8;
        context.beginPath();
        context.moveTo(px - 4, py + 10);
        context.lineTo(px, py - 12);
        context.lineTo(px + 4, py + 10);
        context.closePath();
        context.fill();
      }
    }
    void light;
  }

  function drawWolf(wolf, state) {
    const night = state.phase === 'night';
    const body = wolf.flash > 0 ? '#ffffff' : night ? PALETTE.wolfNight : PALETTE.wolf;
    const dx = wolf.x - state.player.x;
    const dy = wolf.y - state.player.y;
    const facing = Math.atan2(dy, dx);
    context.save();
    context.translate(wolf.x, wolf.y);
    context.rotate(facing);
    context.fillStyle = body;
    context.beginPath();
    context.ellipse(0, 0, 22, 11, 0, 0, Math.PI * 2);
    context.fill();
    // Tail.
    context.beginPath();
    context.moveTo(-20, 0);
    context.quadraticCurveTo(-32, -6, -30, 4);
    context.quadraticCurveTo(-24, 8, -18, 4);
    context.closePath();
    context.fill();
    // Head and ears.
    context.beginPath();
    context.arc(18, 0, 10, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.moveTo(12, -8);
    context.lineTo(15, -16);
    context.lineTo(19, -8);
    context.closePath();
    context.fill();
    // Legs.
    context.strokeStyle = body;
    context.lineWidth = 3;
    const step = Math.sin(state.time * 10 + wolf.x) * 4;
    context.beginPath();
    context.moveTo(-10, 8);
    context.lineTo(-10 + step, 16);
    context.moveTo(10, 8);
    context.lineTo(10 - step, 16);
    context.stroke();
    context.restore();
    // Eyes glow after dark.
    if (night) {
      context.fillStyle = '#ff5a4e';
      const ex = wolf.x + Math.cos(facing) * 22;
      const ey = wolf.y + Math.sin(facing) * 22;
      const px = -Math.sin(facing) * 4;
      const py = Math.cos(facing) * 4;
      context.beginPath();
      context.arc(ex + px, ey + py, 2.2, 0, Math.PI * 2);
      context.arc(ex - px, ey - py, 2.2, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawPlayer(state) {
    const p = state.player;
    if (p.invulnerable > 0 && Math.floor(p.invulnerable * 10) % 2 === 0) return;
    const x = p.x;
    const y = p.y;
    // Shadow.
    context.fillStyle = 'rgba(0,0,0,0.3)';
    context.beginPath();
    context.ellipse(x, y + 14, 16, 6, 0, 0, Math.PI * 2);
    context.fill();
    // Cloak.
    context.fillStyle = PALETTE.cloak;
    context.beginPath();
    context.moveTo(x - 13, y + 12);
    context.quadraticCurveTo(x - 15, y - 8, x, y - 12);
    context.quadraticCurveTo(x + 15, y - 8, x + 13, y + 12);
    context.closePath();
    context.fill();
    // Hood and face.
    context.fillStyle = '#2c4a7d';
    context.beginPath();
    context.arc(x, y - 12, 9, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#f2c9a0';
    context.beginPath();
    context.arc(x + p.fx * 3, y - 11, 5.5, 0, Math.PI * 2);
    context.fill();
    // Lantern in the facing hand.
    context.fillStyle = '#ffd23c';
    context.beginPath();
    context.arc(x + p.fx * 16, y + 2 + p.fy * 6, 4.5, 0, Math.PI * 2);
    context.fill();
    // Axe swing arc.
    if (p.axeCooldown > PLAYER.axeCooldown - 0.18) {
      const a0 = Math.atan2(p.fy, p.fx) - PLAYER.axeArc;
      const a1 = Math.atan2(p.fy, p.fx) + PLAYER.axeArc;
      context.strokeStyle = 'rgba(255, 210, 60, 0.85)';
      context.lineWidth = 5;
      context.beginPath();
      context.arc(x, y, PLAYER.axeRange - 6, a0, a1);
      context.stroke();
    }
    // Gathering progress ring.
    if (p.gatherNode) {
      const frac = p.gatherTime / GATHER.channel;
      context.strokeStyle = 'rgba(255,255,255,0.35)';
      context.lineWidth = 4;
      context.beginPath();
      context.arc(x, y - 26, 12, 0, Math.PI * 2);
      context.stroke();
      context.strokeStyle = '#ffd23c';
      context.beginPath();
      context.arc(x, y - 26, 12, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
      context.stroke();
    }
  }

  function drawParticles(state) {
    for (const pt of state.particles) {
      context.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      context.fillStyle = pt.color;
      context.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
    }
    context.globalAlpha = 1;
    for (const f of state.floats) {
      context.globalAlpha = Math.max(0, f.life / f.maxLife);
      text(f.text, f.x, f.y, 17, f.color, 'center');
    }
    context.globalAlpha = 1;
  }

  function drawDarkness(state) {
    const light = daylight(state);
    if (light > 0.85) return;
    const alpha = Math.round((1 - light) * 0.62 * 255);
    darkCtx.setTransform(1, 0, 0, 1, 0, 0);
    darkCtx.globalCompositeOperation = 'source-over';
    darkCtx.clearRect(0, 0, FIELD.width, FIELD.height);
    darkCtx.fillStyle = `rgba(5, 8, 26, ${alpha / 255})`;
    darkCtx.fillRect(0, 0, FIELD.width, FIELD.height);
    darkCtx.globalCompositeOperation = 'destination-out';
    function hole(x, y, radius, strength) {
      const g = darkCtx.createRadialGradient(x, y, 6, x, y, radius);
      g.addColorStop(0, `rgba(0,0,0,${strength})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      darkCtx.fillStyle = g;
      darkCtx.beginPath();
      darkCtx.arc(x, y, radius, 0, Math.PI * 2);
      darkCtx.fill();
    }
    hole(state.player.x, state.player.y, 135, 0.95);
    for (const s of state.structures) {
      if (s.kind === 'campfire') {
        const flicker = 8 * Math.sin(s.flicker + state.time * 9);
        hole(s.x, s.y, STRUCTURE.campfireLight + flicker, 0.98);
      } else if (s.kind === 'shelter') {
        hole(s.x, s.y, 120, 0.8);
      }
    }
    context.drawImage(darkness, 0, 0);
  }

  function bar(x, y, w, h, frac, fill, label) {
    context.fillStyle = 'rgba(10, 12, 24, 0.72)';
    context.fillRect(x - 2, y - 2, w + 4, h + 4);
    context.fillStyle = '#2c3550';
    context.fillRect(x, y, w, h);
    context.fillStyle = fill;
    context.fillRect(x, y, Math.max(0, Math.min(1, frac)) * w, h);
    if (label) text(label, x + 6, y + h - 4, 13, '#ffffff', 'left', 'alphabetic');
  }

  function drawHud(state, ui) {
    const p = state.player;
    // Health and hunger, top left: a drawn heart and berry beside the bars.
    context.fillStyle = PALETTE.hp;
    context.beginPath();
    context.arc(34, 36, 7, 0, Math.PI * 2);
    context.arc(46, 36, 7, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.moveTo(27, 38);
    context.lineTo(40, 52);
    context.lineTo(53, 38);
    context.closePath();
    context.fill();
    bar(52, 26, BAR_W, 20, p.hp / PLAYER.maxHp, PALETTE.hp, `${Math.ceil(p.hp)}`);
    context.fillStyle = PALETTE.berry;
    context.beginPath();
    context.arc(40, 68, 8, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#3f7d3a';
    context.beginPath();
    context.moveTo(40, 60);
    context.lineTo(46, 54);
    context.lineTo(40, 52);
    context.closePath();
    context.fill();
    bar(52, 58, BAR_W, 16, p.hunger / PLAYER.maxHunger, PALETTE.hunger, `${Math.ceil(p.hunger)}`);
    // Day dial, top centre.
    const frac = state.phase === 'day' ? state.time / DAY_LEN : state.time / NIGHT_LEN;
    const dialX = FIELD.width / 2 - 130;
    text(`Day ${state.day} — ${state.phase === 'day' ? 'Daylight' : 'Night'}`, FIELD.width / 2, 34, 24, PALETTE.text, 'center');
    context.fillStyle = 'rgba(10, 12, 24, 0.72)';
    context.fillRect(dialX - 2, 44, 264, 14);
    context.fillStyle = state.phase === 'day' ? '#3f6fb5' : '#1c2340';
    context.fillRect(dialX, 46, 260, 10);
    context.fillStyle = state.phase === 'day' ? '#ffd23c' : '#e8e6da';
    context.beginPath();
    context.arc(dialX + frac * 260, 51, 9, 0, Math.PI * 2);
    context.fill();
    // Wolves tonight, top right.
    if (state.phase === 'night') {
      const left = state.wolvesTonight - state.wolvesSlainTonight;
      text(`Wolves tonight: ${left}`, FIELD.width - 26, 44, 22, left > 0 ? PALETTE.danger : PALETTE.text, 'right');
    } else {
      text(`Survived ${state.day - 1} night${state.day - 1 === 1 ? '' : 's'}`, FIELD.width - 26, 44, 22, PALETTE.text, 'right');
    }
    // Inventory and build buttons, bottom.
    const invY = FIELD.height - 58;
    context.fillStyle = 'rgba(10, 12, 24, 0.72)';
    context.fillRect(18, invY - 6, 300, 46);
    // Log icon.
    context.fillStyle = '#8a6b42';
    context.fillRect(30, invY + 12, 22, 10);
    context.fillStyle = '#b89a68';
    context.beginPath();
    context.arc(52, invY + 17, 5, 0, Math.PI * 2);
    context.fill();
    text(String(state.inv.wood), 62, invY + 25, 22, PALETTE.text, 'left', 'alphabetic');
    // Stone icon.
    context.fillStyle = '#8d9299';
    context.beginPath();
    context.moveTo(106, invY + 24);
    context.lineTo(114, invY + 10);
    context.lineTo(126, invY + 12);
    context.lineTo(130, invY + 24);
    context.closePath();
    context.fill();
    text(String(state.inv.stone), 138, invY + 25, 22, PALETTE.text, 'left', 'alphabetic');
    // Berry icon.
    context.fillStyle = PALETTE.berry;
    context.beginPath();
    context.arc(196, invY + 17, 8, 0, Math.PI * 2);
    context.fill();
    text(String(state.inv.food), 214, invY + 25, 22, PALETTE.text, 'left', 'alphabetic');
    // Build buttons.
    const buttons = [
      { key: '1', kind: 'campfire', label: 'Campfire', cost: `${COST.campfire.wood} wood ${COST.campfire.stone} stone` },
      { key: '2', kind: 'shelter', label: 'Shelter', cost: `${COST.shelter.wood} wood ${COST.shelter.stone} stone` },
      { key: '3', kind: 'spikes', label: 'Spikes', cost: `${COST.spikes.wood} wood` },
    ];
    let bx = FIELD.width / 2 - 165;
    for (const b of buttons) {
      const afford = state.inv.wood >= COST[b.kind].wood && state.inv.stone >= COST[b.kind].stone;
      const selected = ui.buildKind === b.kind;
      context.fillStyle = selected ? '#3f6fb5' : afford ? 'rgba(10, 12, 24, 0.72)' : 'rgba(10, 12, 24, 0.4)';
      context.fillRect(bx, invY - 6, 106, 46);
      context.strokeStyle = selected ? '#ffd23c' : '#2c3550';
      context.lineWidth = selected ? 3 : 1;
      context.strokeRect(bx, invY - 6, 106, 46);
      text(`[${b.key}] ${b.label}`, bx + 53, invY + 12, 14, afford || selected ? PALETTE.text : PALETTE.muted, 'center');
      text(b.cost, bx + 53, invY + 30, 12, afford || selected ? PALETTE.hunger : PALETTE.muted, 'center');
      bx += 112;
    }
    // Context hint, bottom right.
    let hint = 'WASD move · E gather · Space swing · Q eat';
    if (ui.buildKind) hint = 'Click the ground to place — Esc cancels';
    else if (p.gatherNode) hint = 'Working… hold E';
    else if (ui.nearNode) hint = `E — ${ui.nearNode === 'tree' ? 'Chop pine' : ui.nearNode === 'rock' ? 'Mine stone' : 'Pick berries'}`;
    text(hint, FIELD.width - 26, FIELD.height - 24, 16, PALETTE.muted, 'right');
    // Build ghost.
    if (ui.buildKind && ui.mouse && ui.mouse.inside) {
      const ok = ui.canPlaceHere;
      context.globalAlpha = 0.75;
      if (ui.buildKind === 'campfire') {
        context.fillStyle = ok ? PALETTE.fire : PALETTE.danger;
        context.beginPath();
        context.arc(ui.mouse.x, ui.mouse.y, 18, 0, Math.PI * 2);
        context.fill();
      } else if (ui.buildKind === 'shelter') {
        context.fillStyle = ok ? '#8a6b42' : PALETTE.danger;
        context.fillRect(ui.mouse.x - 26, ui.mouse.y - 20, 52, 34);
      } else {
        context.fillStyle = ok ? '#6b4a2f' : PALETTE.danger;
        context.beginPath();
        context.arc(ui.mouse.x, ui.mouse.y, STRUCTURE.spikesRadius, 0, Math.PI * 2);
        context.fill();
      }
      context.globalAlpha = 1;
      context.strokeStyle = ok ? '#ffd23c' : PALETTE.danger;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(ui.mouse.x, ui.mouse.y, STRUCTURE.placeRange, 0, Math.PI * 2);
      context.stroke();
    }
  }

  function drawPanel(title, lines, prompt, accent) {
    const width = 660;
    const height = 150 + lines.length * 32 + 64;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(8, 10, 20, 0.55)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    text(title, FIELD.width / 2, y + 66, 46, accent || PALETTE.text, 'center');
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], FIELD.width / 2, y + 118 + i * 32, 20, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 30, 22, PALETTE.fireCore, 'center');
  }

  /** Paint one frame: the vale, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best, ui) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    const s = view.dpr * view.scale;
    context.setTransform(s, 0, 0, s, view.dpr * view.x, view.dpr * view.y);
    drawSky(state);
    drawGround(state);
    for (const node of state.nodes) drawNode(node, state);
    for (const st of state.structures) drawStructure(st, state);
    for (const wolf of state.wolves) drawWolf(wolf, state);
    drawPlayer(state);
    drawParticles(state);
    drawDarkness(state);
    if (screen === SCREEN_TITLE) {
      const bestLine = best.days > 0 ? `Best: survived ${best.days} night${best.days === 1 ? '' : 's'} · ${best.wolves} wolves beaten` : 'No one has survived a night yet.';
      drawPanel('EMBERLIGHT', [
        'Survive three nights in the Ashen Vale.',
        'Gather wood, stone and berries by day.',
        'Build a campfire, a shelter and spike traps.',
        'When the wolves come, stay in the light.',
        '',
        'WASD / arrows move · E gather · Space swing axe · Q eat',
        '1 / 2 / 3 build · P pause · M mute',
        '',
        bestLine,
      ], 'Press Space or click to begin', '#ffd23c');
      return;
    }
    drawHud(state, ui || {});
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The vale waits for you.'], 'Press P to carry on');
    } else if (screen === SCREEN_WIN) {
      drawPanel('You survived three nights!', [
        `Dawn breaks on day ${state.day}. The vale is yours.`,
        `Wood ${state.stats.wood} · Stone ${state.stats.stone} · Berries ${state.stats.food}`,
        `Wolves beaten ${state.stats.wolves} · Built ${state.stats.built}`,
        '',
        `Best: survived ${Math.max(best.days, NIGHTS_TO_WIN)} nights`,
      ], 'Press Space or click to play again', '#ffd23c');
    } else if (screen === SCREEN_DEAD) {
      drawPanel('The vale claims another…', [
        `You fell on day ${state.day}, ${state.phase === 'night' ? 'in the dark' : 'in daylight'}.`,
        `Wood ${state.stats.wood} · Stone ${state.stats.stone} · Berries ${state.stats.food}`,
        `Wolves beaten ${state.stats.wolves} · Built ${state.stats.built}`,
      ], 'Press Space or click to try again', PALETTE.danger);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toField };
}
