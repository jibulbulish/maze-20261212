// Seeded randomness and maze carving.
// One job: turn a seed into a fair maze — corridors, loops, a true solution,
// and honest places to hide keys, moths and sluice wheels.

import { DIRS } from './config.js';

// mulberry32: tiny, fast, and the same garden grows from the same seed.
export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export const cellIndex = (cols, x, y) => y * cols + x;
export const inBounds = (cols, rows, x, y) => x >= 0 && y >= 0 && x < cols && y < rows;

// Edge key for the passage between a cell and its neighbour in direction d.
// Normalised so both sides of the same passage produce the same key.
export function edgeKey(cols, x, y, dirIndex) {
  const d = DIRS[dirIndex];
  const nx = x + d.dx;
  const ny = y + d.dy;
  const a = cellIndex(cols, x, y);
  const b = cellIndex(cols, nx, ny);
  return a < b ? a + ':' + b : b + ':' + a;
}

// Recursive-backtracker carving, then braiding: knock out a few extra walls
// so the garden has loops and a wrong turn is a detour, not a death sentence.
export function carveMaze(cols, rows, rng, braidRatio) {
  const walls = new Uint8Array(cols * rows).fill(15);
  const visited = new Uint8Array(cols * rows);
  const stack = [[0, rows - 1]];
  visited[cellIndex(cols, 0, rows - 1)] = 1;
  while (stack.length > 0) {
    const [x, y] = stack[stack.length - 1];
    const options = [];
    for (let i = 0; i < 4; i++) {
      const nx = x + DIRS[i].dx;
      const ny = y + DIRS[i].dy;
      if (inBounds(cols, rows, nx, ny) && !visited[cellIndex(cols, nx, ny)]) options.push(i);
    }
    if (options.length === 0) { stack.pop(); continue; }
    const dirIndex = options[Math.floor(rng() * options.length)];
    const d = DIRS[dirIndex];
    const nx = x + d.dx;
    const ny = y + d.dy;
    walls[cellIndex(cols, x, y)] &= ~d.bit;
    walls[cellIndex(cols, nx, ny)] &= ~d.opposite;
    visited[cellIndex(cols, nx, ny)] = 1;
    stack.push([nx, ny]);
  }
  // Braid: open extra loops, preferring dead ends.
  const loopEdges = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      for (const dirIndex of [1, 2]) { // east, south: each wall once
        const d = DIRS[dirIndex];
        const nx = x + d.dx;
        const ny = y + d.dy;
        if (!inBounds(cols, rows, nx, ny)) continue;
        if (!(walls[cellIndex(cols, x, y)] & d.bit)) continue;
        const deadA = openDegree(walls, cols, x, y) === 1;
        const deadB = openDegree(walls, cols, nx, ny) === 1;
        if (rng() < braidRatio * (deadA || deadB ? 2.2 : 0.7)) {
          walls[cellIndex(cols, x, y)] &= ~d.bit;
          walls[cellIndex(cols, nx, ny)] &= ~d.opposite;
          loopEdges.push(edgeKey(cols, x, y, dirIndex));
        }
      }
    }
  }
  return { walls, loopEdges };
}

export function openDegree(walls, cols, x, y) {
  const w = walls[cellIndex(cols, x, y)];
  let degree = 0;
  for (const d of DIRS) if (!(w & d.bit)) degree++;
  return degree;
}

// Breadth-first distances through open passages. `blocked` is a Set of edge
// keys (locked gates, closed sluices) treated as walls for this search.
export function bfsDistances(maze, cols, rows, sx, sy, blocked) {
  const dist = new Int32Array(cols * rows).fill(-1);
  const parent = new Int32Array(cols * rows).fill(-1);
  const queue = [cellIndex(cols, sx, sy)];
  dist[queue[0]] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const x = cur % cols;
    const y = Math.floor(cur / cols);
    for (let i = 0; i < 4; i++) {
      const d = DIRS[i];
      if (maze.walls[cur] & d.bit) continue;
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (!inBounds(cols, rows, nx, ny)) continue;
      if (blocked && blocked.has(edgeKey(cols, x, y, i))) continue;
      const next = cellIndex(cols, nx, ny);
      if (dist[next] !== -1) continue;
      dist[next] = dist[cur] + 1;
      parent[next] = cur;
      queue.push(next);
    }
  }
  return { dist, parent };
}

export function pathFromParents(parent, cols, targetIndex) {
  const path = [];
  let cur = targetIndex;
  while (cur !== -1) {
    path.push({ x: cur % cols, y: Math.floor(cur / cols) });
    cur = parent[cur];
  }
  path.reverse();
  return path;
}

// A shuffled copy of cells matching a predicate, for scattering pickups.
export function shuffledCells(cols, rows, rng, accept) {
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (accept(x, y)) cells.push({ x, y });
    }
  }
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  return cells;
}
