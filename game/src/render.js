// All drawing, in code: flooded hedge walls, lantern light, the parchment
// map that inks itself in as you explore, and a ledger HUD big enough to
// read in a screenshot. One job: turn world state into a picture.

import {
  VIEW_W, VIEW_H, MAZE_X, MAZE_Y, MAZE_SIZE, PANEL_X, PANEL_W,
  PALETTE, TUNING, GAME_TITLE, GAME_SUBTITLE, formatTime, rankFor,
} from './config.js';
import { cellIndex } from './random.js';
import { levelScore, exploredRatio } from './world.js';

const FONT = '"Georgia", "Times New Roman", serif';
const SANS = '"Verdana", "Geneva", sans-serif';

// Stable per-cell decoration hash, so leaves and ripples never flicker.
function hash2(x, y, salt = 0) {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) >>> 0;
  h = Math.imul(h ^ (h >> 13), 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

export function mazeGeometry(level) {
  const cell = Math.floor(MAZE_SIZE / Math.max(level.cols, level.rows));
  const w = cell * level.cols;
  const h = cell * level.rows;
  return {
    cell,
    ox: MAZE_X + Math.floor((MAZE_SIZE - w) / 2),
    oy: MAZE_Y + Math.floor((MAZE_SIZE - h) / 2),
    w, h,
  };
}

export function cellAtPoint(level, px, py) {
  const g = mazeGeometry(level);
  const x = Math.floor((px - g.ox) / g.cell);
  const y = Math.floor((py - g.oy) / g.cell);
  if (x < 0 || y < 0 || x >= level.cols || y >= level.rows) return null;
  return { x, y };
}

// --- particles: pickup sparkles, door spray, win fireflies -----------------
const particles = [];
export function spawnParticles(kind, cx, cy, count = 16) {
  const colours = {
    moth: ['#aef2d8', '#eafff5', '#57b97e'],
    key: ['#f4c542', '#ffe9a3', '#fff6d8'],
    door: ['#9fd8ef', '#2e7ea6', '#e8d9b0'],
    flask: ['#ffb35e', '#ffe9a3', '#f4c542'],
    wheel: ['#9fd8ef', '#e8d9b0', '#2e7ea6'],
    win: ['#ffd75e', '#aef2d8', '#fff6d8', '#f4c542'],
    step: ['#7fb6c9'],
    deadend: ['#33566b'],
    bump: ['#3aa06a', '#7adca2', '#26734f'],
  }[kind] || ['#ffffff'];
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.4 + Math.random() * 1.6;
    particles.push({
      x: cx, y: cy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.7,
      life: 0, maxLife: 0.55 + Math.random() * 0.7,
      size: 2 + Math.random() * 3.4,
      colour: colours[Math.floor(Math.random() * colours.length)],
    });
  }
}

function drawParticles(ctx, g, dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life += dt;
    if (p.life >= p.maxLife) { particles.splice(i, 1); continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 1.4 * dt;
    const alpha = 1 - p.life / p.maxLife;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.colour;
    ctx.beginPath();
    ctx.arc(g.ox + (p.x + 0.5) * g.cell, g.oy + (p.y + 0.5) * g.cell, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// --- the maze ---------------------------------------------------------------
function cellBrightness(level, x, y) {
  const { keeper } = level;
  const dist = Math.hypot(x - keeper.px, y - keeper.py);
  const radius = TUNING.sightBase + (level.oil / 100) * TUNING.sightOilBonus;
  const lit = Math.max(0, 1 - dist / radius);
  const explored = level.explored[cellIndex(level.cols, x, y)] === 1;
  if (lit > 0) return 0.34 + 0.66 * Math.pow(lit, 0.6);
  // Unexplored hedges stay a moonlit silhouette — the maze always reads as
  // a maze; the lantern pool and the parchment map are what fill in.
  return explored ? 0.48 : 0.17;
}

function drawFloor(ctx, level, g, now) {
  for (let y = 0; y < level.rows; y++) {
    for (let x = 0; x < level.cols; x++) {
      const b = cellBrightness(level, x, y);
      const px = g.ox + x * g.cell;
      const py = g.oy + y * g.cell;
      ctx.globalAlpha = 1;
      ctx.fillStyle = (x + y) % 2 === 0 ? PALETTE.floorA : PALETTE.floorB;
      ctx.fillRect(px, py, g.cell, g.cell);
      // Wet stone edge catching what light there is.
      ctx.fillStyle = `rgba(190, 226, 238, ${0.10 * b})`;
      ctx.fillRect(px, py, g.cell, 2);
      // Floodwater sheen on some stones, breathing slowly, with a ripple
      // ring so corridors read as water, not void.
      if (hash2(x, y, 7) > 0.5) {
        const shimmer = 0.16 + 0.09 * Math.sin(now / 900 + hash2(x, y, 8) * 6.28);
        ctx.fillStyle = `rgba(110, 196, 230, ${shimmer * b + 0.03})`;
        ctx.beginPath();
        ctx.ellipse(px + g.cell / 2, py + g.cell * 0.66, g.cell * 0.40, g.cell * 0.16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(190, 232, 248, ${0.28 * b})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(px + g.cell * (0.3 + hash2(x, y, 9) * 0.4), py + g.cell * 0.62,
          g.cell * 0.20, g.cell * 0.075, 0, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();
      }
      if (b < 1) {
        ctx.fillStyle = `rgba(4, 10, 18, ${1 - b})`;
        ctx.fillRect(px, py, g.cell, g.cell);
      }
    }
  }
  ctx.globalAlpha = 1;
}

function hedgeSegment(ctx, x1, y1, x2, y2, cell, brightness, seedX, seedY) {
  const thickness = Math.max(5, cell * 0.30);
  ctx.lineCap = 'round';
  ctx.strokeStyle = PALETTE.hedgeDark;
  ctx.lineWidth = thickness + 3;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.strokeStyle = PALETTE.hedge;
  ctx.lineWidth = thickness;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  // Moonlit crest along the top of the hedge, so walls pop off the water.
  ctx.strokeStyle = PALETTE.hedgeLeaf;
  ctx.globalAlpha = 0.35 + 0.5 * brightness;
  ctx.lineWidth = Math.max(2, thickness * 0.34);
  ctx.beginPath(); ctx.moveTo(x1, y1 - thickness * 0.18); ctx.lineTo(x2, y2 - thickness * 0.18); ctx.stroke();
  ctx.globalAlpha = 1;
  // Leaf clusters: little lit blobs along the hedge top.
  const steps = 4;
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const jx = (hash2(seedX, seedY, i + 20) - 0.5) * thickness * 0.7;
    const jy = (hash2(seedY, seedX, i + 30) - 0.5) * thickness * 0.7;
    const lx = x1 + (x2 - x1) * t + jx;
    const ly = y1 + (y2 - y1) * t + jy;
    ctx.fillStyle = hash2(seedX, seedY, i + 40) > 0.45 ? PALETTE.hedgeLeaf : PALETTE.hedgeLeafHi;
    ctx.globalAlpha = 0.45 + 0.55 * brightness;
    ctx.beginPath();
    ctx.arc(lx, ly, thickness * (0.20 + hash2(seedX, seedY, i + 50) * 0.14), 0, Math.PI * 2);
    ctx.fill();
  }
  // A pale night-flower here and there — the garden is drowned, not dead.
  if (hash2(seedX, seedY, 77) > 0.86) {
    const t = 0.25 + hash2(seedX, seedY, 78) * 0.5;
    ctx.globalAlpha = 0.35 + 0.6 * brightness;
    ctx.fillStyle = '#f6d9e8';
    ctx.beginPath();
    ctx.arc(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t - thickness * 0.16,
      Math.max(1.8, thickness * 0.13), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.goldHi;
    ctx.beginPath();
    ctx.arc(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t - thickness * 0.16,
      Math.max(0.9, thickness * 0.055), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawWalls(ctx, level, g) {
  const { walls } = level.maze;
  for (let y = 0; y < level.rows; y++) {
    for (let x = 0; x < level.cols; x++) {
      const w = walls[cellIndex(level.cols, x, y)];
      const px = g.ox + x * g.cell;
      const py = g.oy + y * g.cell;
      const b = cellBrightness(level, x, y);
      if (w & 1) hedgeSegment(ctx, px, py, px + g.cell, py, g.cell, b, x * 2, y * 2);
      if (w & 8) hedgeSegment(ctx, px, py, px, py + g.cell, g.cell, b, x * 2 + 1, y * 2 + 1);
      if (y === level.rows - 1 && (w & 4)) hedgeSegment(ctx, px, py + g.cell, px + g.cell, py + g.cell, g.cell, b, x * 2, y * 2 + 9);
      if (x === level.cols - 1 && (w & 2)) hedgeSegment(ctx, px + g.cell, py, px + g.cell, py + g.cell, g.cell, b, x * 2 + 9, y * 2);
      if (b < 0.48) {
        ctx.fillStyle = `rgba(4, 10, 18, ${Math.min(0.52, (0.48 - b) * 1.7)})`;
        ctx.fillRect(px - 2, py - 2, g.cell + 4, g.cell + 4);
      }
    }
  }
}

function drawGate(ctx, level, g, gate, kind, now) {
  const horizontal = gate.dir === 0 || gate.dir === 2;
  const cx = g.ox + (gate.x + 0.5) * g.cell + (gate.dir === 1 ? g.cell / 2 : gate.dir === 3 ? -g.cell / 2 : 0);
  const cy = g.oy + (gate.y + 0.5) * g.cell + (gate.dir === 2 ? g.cell / 2 : gate.dir === 0 ? -g.cell / 2 : 0);
  const half = g.cell * 0.52;
  ctx.save();
  ctx.translate(cx, cy);
  if (!horizontal) ctx.rotate(Math.PI / 2);
  if (gate.open) {
    // Swung wide and sunk: two stub posts and calm water.
    ctx.fillStyle = PALETTE.stone;
    ctx.fillRect(-half, -3, 7, 6);
    ctx.fillRect(half - 7, -3, 7, 6);
    ctx.fillStyle = 'rgba(94, 178, 214, 0.35)';
    ctx.fillRect(-half + 7, -2, half * 2 - 14, 4);
  } else if (kind === 'door') {
    // Iron tide-gate with a brass lock the size of a promise.
    ctx.fillStyle = '#22303c';
    ctx.fillRect(-half, -g.cell * 0.16, half * 2, g.cell * 0.32);
    ctx.strokeStyle = '#54687a';
    ctx.lineWidth = 2.4;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(i * half / 3.4, -g.cell * 0.16);
      ctx.lineTo(i * half / 3.4, g.cell * 0.16);
      ctx.stroke();
    }
    ctx.strokeStyle = '#8fa9ba';
    ctx.lineWidth = 3;
    ctx.strokeRect(-half, -g.cell * 0.16, half * 2, g.cell * 0.32);
    const pulse = 1 + 0.08 * Math.sin(now / 280);
    ctx.fillStyle = PALETTE.gold;
    ctx.beginPath(); ctx.arc(0, 0, g.cell * 0.17 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6b4d08';
    ctx.beginPath(); ctx.arc(0, -g.cell * 0.04, g.cell * 0.055, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(-g.cell * 0.028, 0, g.cell * 0.056, g.cell * 0.09);
  } else {
    // Closed sluice: a wall of held-back water with foam teeth.
    const grad = ctx.createLinearGradient(0, -g.cell * 0.2, 0, g.cell * 0.2);
    grad.addColorStop(0, '#3d97c4');
    grad.addColorStop(0.5, '#1d5f83');
    grad.addColorStop(1, '#123f59');
    ctx.fillStyle = grad;
    ctx.fillRect(-half, -g.cell * 0.2, half * 2, g.cell * 0.4);
    ctx.strokeStyle = 'rgba(220, 245, 255, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= 8; i++) {
      const fx = -half + (i / 8) * half * 2;
      const fy = -g.cell * 0.2 + Math.sin(now / 240 + i * 1.7) * 2.2;
      if (i === 0) ctx.moveTo(fx, fy); else ctx.lineTo(fx, fy);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawPickups(ctx, level, g, now) {
  const centre = (x, y) => [g.ox + (x + 0.5) * g.cell, g.oy + (y + 0.5) * g.cell];
  for (const moth of level.moths) {
    if (moth.taken) continue;
    const [cx, cy] = centre(moth.x, moth.y);
    const bob = Math.sin(now / 320 + hash2(moth.x, moth.y, 3) * 6.28) * g.cell * 0.09;
    const flap = Math.abs(Math.sin(now / 90 + moth.x)) * 0.7 + 0.3;
    ctx.save();
    ctx.translate(cx, cy + bob);
    const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, g.cell * 0.55);
    glow.addColorStop(0, 'rgba(174, 242, 216, 0.55)');
    glow.addColorStop(1, 'rgba(174, 242, 216, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, g.cell * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = PALETTE.moth;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * g.cell * 0.16 * flap, -g.cell * 0.05, g.cell * 0.17, g.cell * 0.09, side * -0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#eafff5';
    ctx.beginPath(); ctx.ellipse(0, 0, g.cell * 0.055, g.cell * 0.13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  for (const key of level.keys) {
    if (key.taken) continue;
    const [cx, cy] = centre(key.x, key.y);
    const bob = Math.sin(now / 380) * g.cell * 0.05;
    ctx.save();
    ctx.translate(cx, cy + bob);
    ctx.rotate(-0.6);
    const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, g.cell * 0.6);
    glow.addColorStop(0, 'rgba(244, 197, 66, 0.5)');
    glow.addColorStop(1, 'rgba(244, 197, 66, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, g.cell * 0.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = Math.max(3, g.cell * 0.09);
    ctx.beginPath(); ctx.arc(-g.cell * 0.16, 0, g.cell * 0.15, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-g.cell * 0.02, 0);
    ctx.lineTo(g.cell * 0.34, 0);
    ctx.moveTo(g.cell * 0.22, 0);
    ctx.lineTo(g.cell * 0.22, g.cell * 0.14);
    ctx.moveTo(g.cell * 0.34, 0);
    ctx.lineTo(g.cell * 0.34, g.cell * 0.18);
    ctx.stroke();
    ctx.restore();
  }
  for (const flask of level.flasks) {
    if (flask.taken) continue;
    const [cx, cy] = centre(flask.x, flask.y);
    ctx.save();
    ctx.translate(cx, cy);
    const fGlow = ctx.createRadialGradient(0, 0, 1, 0, 0, g.cell * 0.55);
    fGlow.addColorStop(0, 'rgba(255, 179, 94, 0.5)');
    fGlow.addColorStop(1, 'rgba(255, 179, 94, 0)');
    ctx.fillStyle = fGlow;
    ctx.beginPath(); ctx.arc(0, 0, g.cell * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7a4a1e';
    ctx.beginPath();
    ctx.moveTo(-g.cell * 0.07, -g.cell * 0.26);
    ctx.lineTo(g.cell * 0.07, -g.cell * 0.26);
    ctx.lineTo(g.cell * 0.16, g.cell * 0.05);
    ctx.quadraticCurveTo(g.cell * 0.17, g.cell * 0.26, 0, g.cell * 0.26);
    ctx.quadraticCurveTo(-g.cell * 0.17, g.cell * 0.26, -g.cell * 0.16, g.cell * 0.05);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffb35e';
    ctx.fillRect(-g.cell * 0.12, g.cell * 0.02, g.cell * 0.24, g.cell * 0.16);
    ctx.fillStyle = PALETTE.goldHi;
    ctx.fillRect(-g.cell * 0.08, -g.cell * 0.33, g.cell * 0.16, g.cell * 0.08);
    ctx.restore();
  }
  for (const wheel of level.wheels) {
    const [cx, cy] = centre(wheel.x, wheel.y);
    ctx.save();
    ctx.translate(cx, cy);
    // A wheel you can turn should look turnable from across the garden:
    // pale halo, brass rim, hub, and handle pegs on the spokes.
    const wGlow = ctx.createRadialGradient(0, 0, 1, 0, 0, g.cell * 0.62);
    wGlow.addColorStop(0, 'rgba(159, 216, 239, 0.42)');
    wGlow.addColorStop(1, 'rgba(159, 216, 239, 0)');
    ctx.fillStyle = wGlow;
    ctx.beginPath(); ctx.arc(0, 0, g.cell * 0.62, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#d9a75e';
    ctx.lineWidth = Math.max(3.5, g.cell * 0.10);
    ctx.beginPath(); ctx.arc(0, 0, g.cell * 0.34, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#b98a4a';
    ctx.lineWidth = Math.max(2.5, g.cell * 0.07);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + now / 4000;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * g.cell * 0.34, Math.sin(a) * g.cell * 0.34);
      ctx.lineTo(Math.cos(a + Math.PI) * g.cell * 0.34, Math.sin(a + Math.PI) * g.cell * 0.34);
      ctx.stroke();
      ctx.fillStyle = '#e8c98a';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * g.cell * 0.40, Math.sin(a) * g.cell * 0.40,
        Math.max(2.4, g.cell * 0.065), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = PALETTE.water;
    ctx.beginPath(); ctx.arc(0, 0, g.cell * 0.11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8f6fc';
    ctx.beginPath(); ctx.arc(0, 0, g.cell * 0.045, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

function drawBeacon(ctx, level, g, now) {
  const { exit } = level;
  const cx = g.ox + (exit.x + 0.5) * g.cell;
  const cy = g.oy + (exit.y + 0.5) * g.cell;
  // The light column is visible over the hedges from anywhere: the way out
  // is always marked, the puzzle is reaching it. Two nested beams — a wide
  // golden wash and a bright core — so it reads at thumbnail size.
  const beamW = g.cell * (0.72 + 0.10 * Math.sin(now / 500));
  for (const [wScale, alpha] of [[1, 0.34], [0.45, 0.5]]) {
    const beam = ctx.createLinearGradient(cx, g.oy - 10, cx, cy);
    beam.addColorStop(0, 'rgba(255, 215, 94, 0)');
    beam.addColorStop(0.55, `rgba(255, 215, 94, ${alpha * 0.55})`);
    beam.addColorStop(1, `rgba(255, 233, 163, ${alpha})`);
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(cx - beamW * wScale * 0.32, cy);
    ctx.lineTo(cx - beamW * wScale, g.oy - 6);
    ctx.lineTo(cx + beamW * wScale, g.oy - 6);
    ctx.lineTo(cx + beamW * wScale * 0.32, cy);
    ctx.closePath(); ctx.fill();
  }
  const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, g.cell * 1.9);
  halo.addColorStop(0, 'rgba(255, 248, 226, 0.95)');
  halo.addColorStop(0.35, 'rgba(255, 215, 94, 0.5)');
  halo.addColorStop(1, 'rgba(255, 215, 94, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(cx, cy, g.cell * 1.9, 0, Math.PI * 2); ctx.fill();
  // Breathing rings on the water around the arch.
  for (let i = 0; i < 2; i++) {
    const ring = ((now / 1600) + i * 0.5) % 1;
    ctx.strokeStyle = `rgba(255, 215, 94, ${0.55 * (1 - ring)})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(cx, cy + g.cell * 0.34, g.cell * (0.3 + ring * 0.75),
      g.cell * (0.12 + ring * 0.3), 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Sparks rising through the beam, deterministic so shots never flicker.
  for (let i = 0; i < 9; i++) {
    const rise = ((now / 2600) + hash2(i, 41)) % 1;
    const sx = cx + (hash2(i, 42) - 0.5) * g.cell * 0.8;
    const sy = cy - rise * g.cell * 3.2;
    if (sy < g.oy) continue;
    ctx.globalAlpha = 0.85 * (1 - rise);
    ctx.fillStyle = PALETTE.goldHi;
    ctx.beginPath(); ctx.arc(sx, sy, 2.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Stone arch with a hanging lantern-heart, rim-lit gold.
  ctx.strokeStyle = '#c8d8de';
  ctx.lineWidth = Math.max(4, g.cell * 0.13);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - g.cell * 0.38, cy + g.cell * 0.42);
  ctx.lineTo(cx - g.cell * 0.38, cy - g.cell * 0.20);
  ctx.quadraticCurveTo(cx, cy - g.cell * 0.58, cx + g.cell * 0.38, cy - g.cell * 0.20);
  ctx.lineTo(cx + g.cell * 0.38, cy + g.cell * 0.42);
  ctx.stroke();
  const heart = 1 + 0.12 * Math.sin(now / 300);
  ctx.fillStyle = PALETTE.beaconCore;
  ctx.beginPath(); ctx.arc(cx, cy - g.cell * 0.10, g.cell * 0.20 * heart, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = PALETTE.beacon;
  ctx.beginPath(); ctx.arc(cx, cy - g.cell * 0.10, g.cell * 0.125 * heart, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fffdf4';
  ctx.beginPath(); ctx.arc(cx, cy - g.cell * 0.10, g.cell * 0.055 * heart, 0, Math.PI * 2); ctx.fill();
  // EXIT pill: gold-rimmed, clamped inside the maze so it never clips.
  const fontPx = Math.max(14, g.cell * 0.42);
  ctx.font = `bold ${fontPx}px ${SANS}`;
  ctx.textAlign = 'center';
  const pillW = Math.max(64, fontPx * 3.4);
  const pillH = Math.max(24, fontPx * 1.35);
  const labelX = Math.max(g.ox + pillW / 2 + 2, Math.min(g.ox + g.w - pillW / 2 - 2, cx));
  const below = cy + g.cell * 0.62 + pillH < g.oy + g.h - 2;
  const pillY = below ? cy + g.cell * 0.62 : cy - g.cell * 0.72 - pillH;
  ctx.fillStyle = 'rgba(10, 22, 32, 0.92)';
  roundRect(ctx, labelX - pillW / 2, pillY, pillW, pillH, pillH / 2);
  ctx.fill();
  ctx.strokeStyle = PALETTE.gold;
  ctx.lineWidth = 2.2;
  roundRect(ctx, labelX - pillW / 2, pillY, pillW, pillH, pillH / 2);
  ctx.stroke();
  ctx.fillStyle = PALETTE.goldHi;
  ctx.fillText('EXIT', labelX, pillY + pillH * 0.72);
}

function drawKeeper(ctx, level, g, now) {
  const { keeper } = level;
  let px = keeper.px;
  let py = keeper.py;
  if (keeper.bump) {
    const d = [{ dx: 0, dy: -1 }, { dx: 1, dy: 0 }, { dx: 0, dy: 1 }, { dx: -1, dy: 0 }][keeper.bump.dir];
    const recoil = Math.sin(Math.min(1, keeper.bump.t) * Math.PI) * 0.16;
    px += d.dx * recoil;
    py += d.dy * recoil;
  }
  const cx = g.ox + (px + 0.5) * g.cell;
  const cy = g.oy + (py + 0.5) * g.cell;
  const walking = keeper.moving !== null;
  const bob = walking ? Math.abs(Math.sin(now / 70)) * g.cell * 0.05 : Math.sin(now / 600) * g.cell * 0.02;
  // Lantern light pool.
  const radius = (TUNING.sightBase + (level.oil / 100) * TUNING.sightOilBonus) * g.cell;
  const light = ctx.createRadialGradient(cx, cy, g.cell * 0.3, cx, cy, radius);
  light.addColorStop(0, 'rgba(255, 214, 120, 0.30)');
  light.addColorStop(0.6, 'rgba(255, 190, 90, 0.12)');
  light.addColorStop(1, 'rgba(255, 190, 90, 0)');
  ctx.fillStyle = light;
  ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.fill();
  // Ripple ring where the keeper stands in the flood.
  ctx.strokeStyle = 'rgba(159, 216, 239, 0.5)';
  ctx.lineWidth = 2;
  const ripple = ((now / 1400) % 1);
  ctx.globalAlpha = 0.55 * (1 - ripple);
  ctx.beginPath();
  ctx.ellipse(cx, cy + g.cell * 0.34, g.cell * (0.18 + ripple * 0.3), g.cell * (0.07 + ripple * 0.11), 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
  // Soft shadow anchors the keeper to the flooded stones.
  ctx.fillStyle = 'rgba(3, 8, 14, 0.45)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + g.cell * 0.40, g.cell * 0.30, g.cell * 0.11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(cx, cy - bob);
  const flip = keeper.facing === 3 ? -1 : 1;
  // A touch larger than a cell's strict share: the keeper must read as a
  // character in a screenshot, not a red dot.
  ctx.scale(flip * 1.16, 1.16);
  // Cloak.
  ctx.fillStyle = PALETTE.keeperCloak;
  ctx.beginPath();
  ctx.moveTo(0, -g.cell * 0.34);
  ctx.quadraticCurveTo(g.cell * 0.30, -g.cell * 0.05, g.cell * 0.26, g.cell * 0.36);
  ctx.quadraticCurveTo(0, g.cell * 0.26, -g.cell * 0.26, g.cell * 0.36);
  ctx.quadraticCurveTo(-g.cell * 0.30, -g.cell * 0.05, 0, -g.cell * 0.34);
  ctx.fill();
  ctx.fillStyle = PALETTE.keeperCloakDark;
  ctx.beginPath();
  ctx.moveTo(0, -g.cell * 0.34);
  ctx.quadraticCurveTo(g.cell * 0.30, -g.cell * 0.05, g.cell * 0.26, g.cell * 0.36);
  ctx.quadraticCurveTo(g.cell * 0.08, g.cell * 0.30, g.cell * 0.05, -g.cell * 0.10);
  ctx.closePath(); ctx.fill();
  // Hood and face.
  ctx.fillStyle = PALETTE.keeperCloakDark;
  ctx.beginPath(); ctx.arc(0, -g.cell * 0.30, g.cell * 0.20, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = PALETTE.keeperSkin;
  ctx.beginPath(); ctx.arc(g.cell * 0.03, -g.cell * 0.27, g.cell * 0.125, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2b2118';
  ctx.beginPath(); ctx.arc(g.cell * 0.09, -g.cell * 0.29, g.cell * 0.032, 0, Math.PI * 2); ctx.fill();
  // Gold scarf and a warm rim of lantern light down the cloak's front edge.
  ctx.strokeStyle = PALETTE.gold;
  ctx.lineWidth = Math.max(3, g.cell * 0.075);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-g.cell * 0.13, -g.cell * 0.13);
  ctx.quadraticCurveTo(g.cell * 0.05, -g.cell * 0.06, g.cell * 0.17, -g.cell * 0.12);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 214, 120, 0.75)';
  ctx.lineWidth = Math.max(2, g.cell * 0.045);
  ctx.beginPath();
  ctx.moveTo(g.cell * 0.20, -g.cell * 0.18);
  ctx.quadraticCurveTo(g.cell * 0.30, g.cell * 0.08, g.cell * 0.25, g.cell * 0.34);
  ctx.stroke();
  // The lantern, swung ahead.
  const swing = walking ? Math.sin(now / 70) * 0.10 : Math.sin(now / 700) * 0.05;
  const lx = g.cell * (0.34 + swing);
  const ly = g.cell * 0.10;
  ctx.strokeStyle = '#5a4632';
  ctx.lineWidth = Math.max(2.5, g.cell * 0.06);
  ctx.beginPath();
  ctx.moveTo(g.cell * 0.14, g.cell * 0.02);
  ctx.lineTo(lx, ly - g.cell * 0.14);
  ctx.stroke();
  const flame = ctx.createRadialGradient(lx, ly, 1, lx, ly, g.cell * 0.42);
  flame.addColorStop(0, 'rgba(255, 246, 216, 0.95)');
  flame.addColorStop(0.4, 'rgba(255, 190, 90, 0.55)');
  flame.addColorStop(1, 'rgba(255, 190, 90, 0)');
  ctx.fillStyle = flame;
  ctx.beginPath(); ctx.arc(lx, ly, g.cell * 0.42, 0, Math.PI * 2); ctx.fill();
  // Lantern cage: dark frame, brass cap and base, bright heart of flame.
  ctx.fillStyle = 'rgba(24, 18, 12, 0.85)';
  ctx.fillRect(lx - g.cell * 0.105, ly - g.cell * 0.15, g.cell * 0.21, g.cell * 0.30);
  ctx.strokeStyle = '#2e2114';
  ctx.lineWidth = Math.max(2.2, g.cell * 0.055);
  ctx.strokeRect(lx - g.cell * 0.105, ly - g.cell * 0.15, g.cell * 0.21, g.cell * 0.30);
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(lx - g.cell * 0.13, ly - g.cell * 0.20, g.cell * 0.26, g.cell * 0.06);
  ctx.fillRect(lx - g.cell * 0.13, ly + g.cell * 0.15, g.cell * 0.26, g.cell * 0.06);
  ctx.fillStyle = PALETTE.beaconCore;
  ctx.beginPath();
  ctx.ellipse(lx, ly + g.cell * 0.02, g.cell * 0.055, g.cell * 0.10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fffdf4';
  ctx.beginPath();
  ctx.ellipse(lx, ly + g.cell * 0.04, g.cell * 0.026, g.cell * 0.055, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// --- the parchment map --------------------------------------------------------
function drawMap(ctx, run, x, y, w, h, now = 0) {
  const level = run.level;
  const parchment = ctx.createLinearGradient(x, y, x + w, y + h);
  parchment.addColorStop(0, '#f0e0b4');
  parchment.addColorStop(0.55, PALETTE.mapBg);
  parchment.addColorStop(1, '#dcc491');
  ctx.fillStyle = parchment;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = '#8a744a';
  ctx.lineWidth = 3;
  roundRect(ctx, x, y, w, h, 10);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(138, 116, 74, 0.55)';
  ctx.lineWidth = 1.4;
  roundRect(ctx, x + 6, y + 6, w - 12, h - 12, 7);
  ctx.stroke();
  ctx.fillStyle = '#5a4632';
  ctx.font = `bold 19px ${SANS}`;
  ctx.textAlign = 'left';
  ctx.fillText('MAP — inks in as you explore', x + 16, y + 28);
  ctx.textAlign = 'right';
  ctx.fillText(Math.round(exploredRatio(level) * 100) + '% charted', x + w - 16, y + 28);
  const mapY = y + 42;
  const mapH = h - 58;
  // The chart stretches to fill the parchment, like a hand-drawn survey.
  const cellW = (w - 28) / level.cols;
  const cellH = mapH / level.rows;
  const cell = Math.min(cellW, cellH);
  const ox = x + 14;
  const oy = mapY;
  // Faint survey dots over the whole parchment: uncharted is not empty,
  // it is simply not inked yet. A compass rose keeps the keeper honest.
  ctx.fillStyle = 'rgba(122, 96, 58, 0.35)';
  for (let cy = 0; cy < level.rows; cy++) {
    for (let cx = 0; cx < level.cols; cx++) {
      ctx.beginPath();
      ctx.arc(ox + (cx + 0.5) * cellW, oy + (cy + 0.5) * cellH, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.save();
  ctx.translate(x + w - 44, y + h - 42);
  ctx.strokeStyle = 'rgba(90, 70, 50, 0.75)';
  ctx.fillStyle = 'rgba(90, 70, 50, 0.85)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(0, 0, 24, 0, Math.PI * 2); ctx.stroke();
  star(ctx, 0, 0, 21, 6);
  ctx.fill();
  ctx.font = `bold 13px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText('N', 0, -30);
  ctx.restore();
  // Explored corridors first, then hedge ink on their edges.
  for (let cy = 0; cy < level.rows; cy++) {
    for (let cx = 0; cx < level.cols; cx++) {
      if (!level.explored[cellIndex(level.cols, cx, cy)]) continue;
      ctx.fillStyle = PALETTE.mapFloor;
      ctx.fillRect(ox + cx * cellW, oy + cy * cellH, cellW, cellH);
    }
  }
  // The keeper's own trail, in ochre over a dark underlay so the route
  // already walked is the first thing the eye finds on the parchment.
  const trailPath = () => {
    ctx.beginPath();
    level.trail.forEach((p, i) => {
      const tx = ox + (p.x + 0.5) * cellW;
      const ty = oy + (p.y + 0.5) * cellH;
      if (i === 0) ctx.moveTo(tx, ty); else ctx.lineTo(tx, ty);
    });
    ctx.stroke();
  };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(90, 56, 20, 0.85)';
  ctx.lineWidth = Math.max(3.4, cell * 0.52);
  trailPath();
  ctx.strokeStyle = '#e09a3e';
  ctx.lineWidth = Math.max(2.2, cell * 0.34);
  trailPath();
  // Where the walk began: a small inked ring at the trail's first step.
  if (level.trail.length > 0) {
    const s = level.trail[0];
    ctx.strokeStyle = '#5a4632';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(ox + (s.x + 0.5) * cellW, oy + (s.y + 0.5) * cellH,
      Math.max(4, cell * 0.34), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = PALETTE.mapWall;
  ctx.lineWidth = Math.max(2.1, cell * 0.27);
  ctx.beginPath();
  for (let cy = 0; cy < level.rows; cy++) {
    for (let cx = 0; cx < level.cols; cx++) {
      if (!level.explored[cellIndex(level.cols, cx, cy)]) continue;
      const walls = level.maze.walls[cellIndex(level.cols, cx, cy)];
      const px = ox + cx * cellW;
      const py = oy + cy * cellH;
      if (walls & 1) { ctx.moveTo(px, py); ctx.lineTo(px + cellW, py); }
      if (walls & 8) { ctx.moveTo(px, py); ctx.lineTo(px, py + cellH); }
      if (walls & 4) { ctx.moveTo(px, py + cellH); ctx.lineTo(px + cellW, py + cellH); }
      if (walls & 2) { ctx.moveTo(px + cellW, py); ctx.lineTo(px + cellW, py + cellH); }
    }
  }
  ctx.stroke();
  // Gates and sluices the keeper has seen.
  for (const gate of level.doors.values()) {
    if (!level.explored[cellIndex(level.cols, gate.x, gate.y)]) continue;
    ctx.fillStyle = gate.open ? '#7a9a6a' : '#8a5a08';
    const gx = ox + (gate.x + 0.5) * cellW + (gate.dir === 1 ? cellW / 2 : gate.dir === 3 ? -cellW / 2 : 0);
    const gy = oy + (gate.y + 0.5) * cellH + (gate.dir === 2 ? cellH / 2 : gate.dir === 0 ? -cellH / 2 : 0);
    ctx.fillRect(gx - cell * 0.28, gy - cell * 0.28, cell * 0.56, cell * 0.56);
  }
  // Exit star: always charted, it is a beacon after all.
  const ex = ox + (level.exit.x + 0.5) * cellW;
  const ey = oy + (level.exit.y + 0.5) * cellH;
  ctx.fillStyle = '#c9860a';
  star(ctx, ex, ey, Math.max(8, cell * 0.72), Math.max(4, cell * 0.36));
  ctx.fill();
  ctx.strokeStyle = '#7a5206';
  ctx.lineWidth = 1.4;
  star(ctx, ex, ey, Math.max(8, cell * 0.72), Math.max(4, cell * 0.36));
  ctx.stroke();
  // EXIT label on its own parchment chip, so trail ink never strikes
  // through the word.
  const exitFont = Math.max(12, cell * 0.85);
  ctx.font = `bold ${exitFont}px ${SANS}`;
  ctx.textAlign = 'center';
  const chipW = exitFont * 2.9;
  const chipX = Math.max(ox + chipW / 2, Math.min(ox + level.cols * cellW - chipW / 2, ex));
  const chipY = Math.max(oy + 2, ey - Math.max(12, cell * 0.95) - exitFont);
  ctx.fillStyle = 'rgba(244, 234, 198, 0.94)';
  roundRect(ctx, chipX - chipW / 2, chipY, chipW, exitFont * 1.3, 5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(122, 82, 6, 0.7)';
  ctx.lineWidth = 1.3;
  roundRect(ctx, chipX - chipW / 2, chipY, chipW, exitFont * 1.3, 5);
  ctx.stroke();
  ctx.fillStyle = '#6b4d08';
  ctx.fillText('EXIT', chipX, chipY + exitFont * 0.98);
  // Keeper dot: white ring plus a slow pulse, "you are here" at a glance.
  const kx = ox + (level.keeper.px + 0.5) * cellW;
  const ky = oy + (level.keeper.py + 0.5) * cellH;
  const pulse = ((now / 1500) % 1);
  ctx.strokeStyle = `rgba(200, 80, 60, ${0.65 * (1 - pulse)})`;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(kx, ky, Math.max(6, cell * 0.5) + pulse * cell * 0.7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = PALETTE.keeperCloak;
  ctx.beginPath(); ctx.arc(kx, ky, Math.max(5.5, cell * 0.46), 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#fff6d8';
  ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.arc(kx, ky, Math.max(5.5, cell * 0.46), 0, Math.PI * 2); ctx.stroke();
}

function star(ctx, cx, cy, outer, inner) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// --- HUD ledger ---------------------------------------------------------------
function statBox(ctx, x, y, w, label, value, accent = PALETTE.ink, pop = 0) {
  const grad = ctx.createLinearGradient(x, y, x, y + 74);
  grad.addColorStop(0, 'rgba(255, 246, 216, 0.11)');
  grad.addColorStop(1, 'rgba(255, 246, 216, 0.03)');
  ctx.fillStyle = grad;
  roundRect(ctx, x, y, w, 74, 10);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.6;
  roundRect(ctx, x, y, w, 74, 10);
  ctx.stroke();
  // Accent rule under the label ties each number to its colour.
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.8;
  roundRect(ctx, x + w / 2 - 16, y + 30, 32, 3, 1.5);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = PALETTE.inkDim;
  ctx.font = `bold 15px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText(label, x + w / 2, y + 24);
  ctx.fillStyle = accent;
  // Score pops briefly when a pickup lands (pop decays in main.js).
  ctx.font = `bold ${Math.round(36 + pop * 10)}px ${SANS}`;
  ctx.fillText(value, x + w / 2, y + 64);
}

function drawPanel(ctx, run, fx) {
  const level = run.level;
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, PANEL_X, MAZE_Y, PANEL_W, MAZE_SIZE, 14);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 2;
  roundRect(ctx, PANEL_X, MAZE_Y, PANEL_W, MAZE_SIZE, 14);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.goldHi;
  ctx.font = `bold 44px ${FONT}`;
  ctx.fillText(GAME_TITLE, PANEL_X + 24, MAZE_Y + 52);
  ctx.fillStyle = PALETTE.inkDim;
  ctx.font = `italic 19px ${FONT}`;
  ctx.fillText(GAME_SUBTITLE, PANEL_X + 26, MAZE_Y + 80);
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.ink;
  ctx.font = `bold 21px ${SANS}`;
  ctx.fillText('LEVEL ' + (run.levelIndex + 1), PANEL_X + PANEL_W - 24, MAZE_Y + 48);
  ctx.fillStyle = PALETTE.parchmentDim;
  ctx.font = `17px ${FONT}`;
  ctx.fillText(level.spec.name, PANEL_X + PANEL_W - 24, MAZE_Y + 76);

  const boxW = (PANEL_W - 48 - 24) / 3;
  const boxY = MAZE_Y + 98;
  statBox(ctx, PANEL_X + 24, boxY, boxW, 'TIME', formatTime(level.seconds), PALETTE.goldHi);
  statBox(ctx, PANEL_X + 24 + boxW + 12, boxY, boxW, 'STEPS', String(level.steps));
  statBox(ctx, PANEL_X + 24 + (boxW + 12) * 2, boxY, boxW, 'SCORE', String(run.totalScore + (run.phase === 'won' ? 0 : levelScore(level))), PALETTE.moth, fx.scorePop || 0);

  // Keys, moths and the oil gauge.
  const rowY = boxY + 92;
  ctx.textAlign = 'left';
  ctx.font = `bold 22px ${SANS}`;
  ctx.fillStyle = PALETTE.gold;
  const gatesLeft = [...level.doors.values()].filter((d) => !d.open).length;
  ctx.fillText('Keys: ' + level.keysHeld + (gatesLeft > 0 ? '  ·  gates shut: ' + gatesLeft : '  ·  gate open'), PANEL_X + 26, rowY + 8);
  ctx.fillStyle = PALETTE.moth;
  ctx.textAlign = 'right';
  ctx.fillText('✦ Moths ' + level.mothsCaught + '/' + level.moths.length, PANEL_X + PANEL_W - 26, rowY + 8);
  const oilY = rowY + 24;
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.inkDim;
  ctx.font = `bold 15px ${SANS}`;
  ctx.fillText('LANTERN OIL', PANEL_X + 26, oilY + 14);
  const barX = PANEL_X + 150;
  const barW = PANEL_W - 150 - 26;
  ctx.fillStyle = 'rgba(255,246,216,0.12)';
  roundRect(ctx, barX, oilY, barW, 16, 8); ctx.fill();
  const oilColour = level.oil < 22 ? PALETTE.danger : level.oil < 45 ? '#ffb35e' : PALETTE.gold;
  if (level.oil > 0.5) {
    const oilGrad = ctx.createLinearGradient(barX, oilY, barX, oilY + 16);
    oilGrad.addColorStop(0, PALETTE.goldHi);
    oilGrad.addColorStop(0.45, oilColour);
    oilGrad.addColorStop(1, oilColour);
    ctx.fillStyle = oilGrad;
    roundRect(ctx, barX, oilY, Math.max(14, barW * level.oil / 100), 16, 8);
    ctx.fill();
  }
  ctx.fillStyle = level.oil > 14 ? '#5a3d08' : PALETTE.ink;
  ctx.font = `bold 14px ${SANS}`;
  ctx.textAlign = 'right';
  ctx.fillText(Math.round(level.oil) + '%', barX + barW - 8, oilY + 13);
  ctx.textAlign = 'left';
  if (level.oil < 22 && Math.sin(fx.now / 180) > 0) {
    ctx.fillStyle = PALETTE.danger;
    ctx.font = `bold 15px ${SANS}`;
    ctx.fillText('the light is dying — find moths or oil!', PANEL_X + 26, oilY + 38);
  }

  drawMap(ctx, run, PANEL_X + 24, MAZE_Y + 268, PANEL_W - 48, 292, fx.now);

  ctx.fillStyle = PALETTE.inkDim;
  ctx.font = `16px ${SANS}`;
  ctx.textAlign = 'left';
  const footY = MAZE_Y + MAZE_SIZE - 58;
  ctx.fillText('Arrows / WASD walk · Click a corridor to path there', PANEL_X + 26, footY);
  ctx.fillText('P pause · R restart level · M mute' + (fx.muted ? ' (muted)' : ''), PANEL_X + 26, footY + 26);
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.parchmentDim;
  ctx.fillText('par ' + level.parSteps + ' steps', PANEL_X + PANEL_W - 26, footY + 26);
}

// --- overlays -----------------------------------------------------------------
function dimMaze(ctx, alpha = 0.62) {
  ctx.fillStyle = `rgba(5, 12, 20, ${alpha})`;
  ctx.fillRect(MAZE_X, MAZE_Y, MAZE_SIZE, MAZE_SIZE);
}

function centredLines(ctx, lines, cx, startY) {
  let y = startY;
  for (const line of lines) {
    ctx.font = line.font;
    ctx.fillStyle = line.colour;
    ctx.textAlign = 'center';
    ctx.fillText(line.text, cx, y);
    y += line.gap;
  }
  return y;
}

// A soft dark panel behind overlay text: words stay crisp over hedges,
// and the maze still glows around the edges.
function overlayPanel(ctx, y, h) {
  ctx.fillStyle = 'rgba(6, 16, 26, 0.72)';
  roundRect(ctx, MAZE_X + 34, y, MAZE_SIZE - 68, h, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(244, 197, 66, 0.35)';
  ctx.lineWidth = 1.6;
  roundRect(ctx, MAZE_X + 34, y, MAZE_SIZE - 68, h, 18);
  ctx.stroke();
}

// The call to action as a real button, never a dim whisper.
function ctaPill(ctx, text, cx, cy, now) {
  ctx.font = `bold 27px ${SANS}`;
  const w = ctx.measureText(text).width + 56;
  const pulse = 0.5 + 0.5 * Math.sin(now / 420);
  ctx.fillStyle = `rgba(244, 197, 66, ${0.14 + pulse * 0.10})`;
  roundRect(ctx, cx - w / 2, cy - 26, w, 52, 26);
  ctx.fill();
  ctx.strokeStyle = PALETTE.gold;
  ctx.lineWidth = 2.4;
  roundRect(ctx, cx - w / 2, cy - 26, w, 52, 26);
  ctx.stroke();
  ctx.fillStyle = PALETTE.goldHi;
  ctx.textAlign = 'center';
  ctx.fillText(text, cx, cy + 9);
}

function drawTitle(ctx, run, now) {
  dimMaze(ctx, 0.5);
  overlayPanel(ctx, MAZE_Y + 52, MAZE_SIZE - 104);
  const cx = MAZE_X + MAZE_SIZE / 2;
  centredLines(ctx, [
    { text: '✦  ✦  ✦', font: `22px ${SANS}`, colour: PALETTE.moth, gap: 58 },
    { text: GAME_TITLE, font: `bold 92px ${FONT}`, colour: PALETTE.goldHi, gap: 52 },
    { text: GAME_SUBTITLE, font: `italic 30px ${FONT}`, colour: PALETTE.parchment, gap: 66 },
    { text: 'The flood took the garden paths. You keep the lantern.', font: `22px ${SANS}`, colour: PALETTE.ink, gap: 34 },
    { text: 'Chart the hedges, spend brass keys on tide-gates,', font: `22px ${SANS}`, colour: PALETTE.ink, gap: 34 },
    { text: 'turn sluice wheels to re-route the water,', font: `22px ${SANS}`, colour: PALETTE.ink, gap: 34 },
    { text: 'and reach the beacon before your oil dies.', font: `22px ${SANS}`, colour: PALETTE.ink, gap: 58 },
    { text: 'Arrows / WASD or click to walk', font: `bold 23px ${SANS}`, colour: PALETTE.moth, gap: 40 },
  ], cx, MAZE_Y + 118);
  // Legend chips: the three tools that change your route, named up front.
  const chips = [
    { label: 'keys open gates', colour: PALETTE.gold },
    { label: 'wheels re-route water', colour: '#9fd8ef' },
    { label: 'moths refill oil', colour: PALETTE.moth },
  ];
  ctx.font = `bold 15px ${SANS}`;
  const chipY = MAZE_Y + MAZE_SIZE - 148;
  const chipWidths = chips.map((c) => ctx.measureText(c.label).width + 42);
  let chipX = cx - (chipWidths.reduce((a, b) => a + b, 0) + 28) / 2;
  chips.forEach((chip, i) => {
    const w = chipWidths[i];
    ctx.fillStyle = 'rgba(255, 246, 216, 0.07)';
    roundRect(ctx, chipX, chipY, w, 34, 17);
    ctx.fill();
    ctx.strokeStyle = chip.colour;
    ctx.lineWidth = 1.6;
    roundRect(ctx, chipX, chipY, w, 34, 17);
    ctx.stroke();
    ctx.fillStyle = chip.colour;
    ctx.beginPath(); ctx.arc(chipX + 18, chipY + 17, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = PALETTE.ink;
    ctx.textAlign = 'left';
    ctx.fillText(chip.label, chipX + 30, chipY + 22);
    chipX += w + 14;
  });
  ctaPill(ctx, 'press SPACE or click to begin', cx, MAZE_Y + MAZE_SIZE - 82, now);
}

function drawWon(ctx, run, now) {
  dimMaze(ctx, 0.48);
  overlayPanel(ctx, MAZE_Y + 52, MAZE_SIZE - 104);
  const level = run.level;
  const cx = MAZE_X + MAZE_SIZE / 2;
  const rank = rankFor({
    steps: level.steps, parSteps: level.parSteps,
    seconds: level.seconds, parSeconds: level.parSeconds,
  });
  centredLines(ctx, [
    { text: 'THE BEACON CATCHES', font: `bold 47px ${FONT}`, colour: PALETTE.goldHi, gap: 56 },
    { text: 'Level ' + (run.levelIndex + 1) + ' — ' + level.spec.name + ' — is lit again.', font: `italic 22px ${FONT}`, colour: PALETTE.parchment, gap: 74 },
  ], cx, MAZE_Y + 128);
  // Rank medallion, with slow sun-rays and drifting fireflies.
  const medY = MAZE_Y + 300;
  ctx.save();
  ctx.translate(cx, medY);
  ctx.rotate(now / 9000);
  ctx.fillStyle = 'rgba(255, 215, 94, 0.10)';
  for (let i = 0; i < 12; i++) {
    ctx.rotate(Math.PI / 6);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(150, -13);
    ctx.lineTo(150, 13);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  for (let i = 0; i < 22; i++) {
    const fx2 = MAZE_X + 70 + hash2(i, 61) * (MAZE_SIZE - 140);
    const fy2 = MAZE_Y + 90 + hash2(i, 62) * (MAZE_SIZE - 220)
      + Math.sin(now / 800 + i * 1.7) * 7;
    ctx.globalAlpha = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(now / 600 + i * 2.3));
    ctx.fillStyle = i % 3 === 0 ? PALETTE.moth : PALETTE.goldHi;
    ctx.beginPath(); ctx.arc(fx2, fy2, 2.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  const glow = ctx.createRadialGradient(cx, medY, 4, cx, medY, 96);
  glow.addColorStop(0, 'rgba(255, 215, 94, 0.55)');
  glow.addColorStop(1, 'rgba(255, 215, 94, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, medY, 96, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = PALETTE.gold;
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(cx, medY, 62, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = PALETTE.goldHi;
  ctx.font = `bold 74px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(rank.grade, cx, medY + 26);
  centredLines(ctx, [
    { text: rank.word, font: `italic 26px ${FONT}`, colour: PALETTE.moth, gap: 58 },
    { text: `Time ${formatTime(level.seconds)}   ·   Steps ${level.steps} (par ${level.parSteps})   ·   Moths ${level.mothsCaught}/${level.moths.length}`, font: `bold 23px ${SANS}`, colour: PALETTE.ink, gap: 38 },
    { text: `Map charted ${Math.round(exploredRatio(level) * 100)}%   ·   Wrong turns retraced ${level.backtracks}   ·   Score ${run.totalScore}`, font: `bold 19px ${SANS}`, colour: PALETTE.parchment, gap: 64 },
  ], cx, medY + 118);
  ctaPill(ctx, 'SPACE / click: next garden', cx, MAZE_Y + MAZE_SIZE - 82, now);
}

function drawPaused(ctx) {
  dimMaze(ctx, 0.6);
  const cx = MAZE_X + MAZE_SIZE / 2;
  centredLines(ctx, [
    { text: 'PAUSED', font: `bold 64px ${FONT}`, colour: PALETTE.goldHi, gap: 54 },
    { text: 'The tide holds its breath.', font: `italic 24px ${FONT}`, colour: PALETTE.parchment, gap: 52 },
    { text: 'P or SPACE to keep walking · R to restart', font: `bold 22px ${SANS}`, colour: PALETTE.ink, gap: 30 },
  ], cx, MAZE_Y + 280);
}

function drawToast(ctx, run) {
  if (!run.toast) return;
  ctx.font = `italic 22px ${FONT}`;
  const w = ctx.measureText(run.toast).width + 44;
  const x = MAZE_X + (MAZE_SIZE - w) / 2;
  const y = MAZE_Y + MAZE_SIZE - 58;
  ctx.fillStyle = 'rgba(8, 20, 30, 0.92)';
  roundRect(ctx, x, y, w, 42, 21);
  ctx.fill();
  ctx.strokeStyle = 'rgba(244, 197, 66, 0.65)';
  ctx.lineWidth = 1.8;
  roundRect(ctx, x, y, w, 42, 21);
  ctx.stroke();
  ctx.fillStyle = PALETTE.parchment;
  ctx.textAlign = 'center';
  ctx.fillText(run.toast, MAZE_X + MAZE_SIZE / 2, y + 28);
}

// --- frame --------------------------------------------------------------------
export function drawFrame(ctx, run, fx) {
  const level = run.level;
  const now = fx.now;
  ctx.fillStyle = PALETTE.nightDeep;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Faint stars / drifting spores over the whole scene.
  for (let i = 0; i < 70; i++) {
    const sx = hash2(i, 11) * VIEW_W;
    const sy = hash2(i, 23) * VIEW_H;
    ctx.globalAlpha = 0.10 + 0.16 * (0.5 + 0.5 * Math.sin(now / 1100 + i));
    ctx.fillStyle = '#cfe8ef';
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;

  const g = mazeGeometry(level);
  ctx.save();
  if (fx.shake > 0) {
    ctx.translate((Math.random() - 0.5) * fx.shake, (Math.random() - 0.5) * fx.shake);
  }
  // Maze backdrop slab.
  ctx.fillStyle = PALETTE.night;
  roundRect(ctx, MAZE_X - 6, MAZE_Y - 6, MAZE_SIZE + 12, MAZE_SIZE + 12, 16);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 2;
  roundRect(ctx, MAZE_X - 6, MAZE_Y - 6, MAZE_SIZE + 12, MAZE_SIZE + 12, 16);
  ctx.stroke();
  ctx.save();
  roundRect(ctx, MAZE_X, MAZE_Y, MAZE_SIZE, MAZE_SIZE, 12);
  ctx.clip();
  drawFloor(ctx, level, g, now);
  // Click-to-move route preview dots.
  if (level.walkQueue.length > 0) {
    // Route preview: gold dots with a dark rim, marching toward the goal.
    level.walkQueue.forEach((p, i) => {
      const marching = 0.65 + 0.35 * Math.sin(now / 160 - i * 0.9);
      ctx.globalAlpha = marching;
      ctx.fillStyle = PALETTE.goldHi;
      ctx.beginPath();
      ctx.arc(g.ox + (p.x + 0.5) * g.cell, g.oy + (p.y + 0.5) * g.cell, Math.max(3, g.cell * 0.11), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(90, 56, 20, 0.8)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
  }
  drawPickups(ctx, level, g, now);
  for (const gate of level.doors.values()) drawGate(ctx, level, g, gate, 'door', now);
  for (const gate of level.sluices.values()) drawGate(ctx, level, g, gate, 'sluice', now);
  drawWalls(ctx, level, g);
  drawBeacon(ctx, level, g, now); // the beacon light spills over the hedges
  drawKeeper(ctx, level, g, now);
  drawParticles(ctx, g, fx.dt);
  // Gentle vignette: the garden falls away at the corners, the lantern
  // pool stays the brightest place on screen.
  const vig = ctx.createRadialGradient(
    MAZE_X + MAZE_SIZE / 2, MAZE_Y + MAZE_SIZE / 2, MAZE_SIZE * 0.42,
    MAZE_X + MAZE_SIZE / 2, MAZE_Y + MAZE_SIZE / 2, MAZE_SIZE * 0.78);
  vig.addColorStop(0, 'rgba(3, 8, 14, 0)');
  vig.addColorStop(1, 'rgba(3, 8, 14, 0.34)');
  ctx.fillStyle = vig;
  ctx.fillRect(MAZE_X, MAZE_Y, MAZE_SIZE, MAZE_SIZE);
  // Dead-end sigh: the edges of the world close in for a breath.
  if (fx.deadendPulse > 0) {
    const v = ctx.createRadialGradient(
      MAZE_X + MAZE_SIZE / 2, MAZE_Y + MAZE_SIZE / 2, MAZE_SIZE * 0.28,
      MAZE_X + MAZE_SIZE / 2, MAZE_Y + MAZE_SIZE / 2, MAZE_SIZE * 0.72);
    v.addColorStop(0, 'rgba(3, 8, 14, 0)');
    v.addColorStop(1, `rgba(3, 8, 14, ${0.55 * fx.deadendPulse})`);
    ctx.fillStyle = v;
    ctx.fillRect(MAZE_X, MAZE_Y, MAZE_SIZE, MAZE_SIZE);
  }
  ctx.restore();
  ctx.restore();

  drawPanel(ctx, run, fx);
  if (run.phase === 'title') drawTitle(ctx, run, now);
  else if (run.phase === 'won') drawWon(ctx, run, now);
  else if (run.phase === 'paused') drawPaused(ctx);
  else drawToast(ctx, run);
}
