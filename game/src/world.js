// The garden's state and rules.
// One job: build a level (gates on the true route, keys reachable before
// them, sluices on loops), move the keeper, and keep the run's ledger —
// time, steps, oil, score. Rendering and input only read this state.

import { DIRS, TUNING, levelSpec } from './config.js';
import {
  makeRng, hashSeed, carveMaze, bfsDistances, pathFromParents,
  shuffledCells, openDegree, edgeKey, cellIndex, inBounds,
} from './random.js';

export function createRun(seedText) {
  return {
    seedText,
    levelIndex: 0,
    totalScore: 0,
    totalMoths: 0,
    levelsCleared: 0,
    level: null,
    phase: 'title', // title | playing | paused | won
    toast: '',
    toastUntil: 0,
    events: [], // sound/particle cues drained by main each frame
  };
}

export function startLevel(run, levelIndex) {
  const spec = levelSpec(levelIndex);
  const rng = makeRng(hashSeed(run.seedText + ':level:' + levelIndex));
  const { cols, rows } = spec;
  const maze = carveMaze(cols, rows, rng, spec.braid);
  const start = { x: 0, y: rows - 1 };
  // The beacon stands at the far end of the longest honest walk from start.
  const fromStart = bfsDistances(maze, cols, rows, start.x, start.y, null);
  let exit = { x: cols - 1, y: 0 };
  let best = -1;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const d = fromStart.dist[cellIndex(cols, x, y)];
      if (d > best) { best = d; exit = { x, y }; }
    }
  }
  const solution = pathFromParents(fromStart.parent, cols, cellIndex(cols, exit.x, exit.y));

  // Tide-gates sit ON the solution, so a brass key is never optional.
  const doors = new Map(); // edgeKey -> {x,y,dir,open}
  const doorEdges = [];
  for (let i = 0; i < spec.doors; i++) {
    const at = Math.floor(solution.length * (0.38 + 0.3 * i));
    const a = solution[Math.min(at, solution.length - 2)];
    const b = solution[Math.min(at + 1, solution.length - 1)];
    const dir = DIRS.findIndex((d) => a.x + d.dx === b.x && a.y + d.dy === b.y);
    const key = edgeKey(cols, a.x, a.y, dir);
    if (!doors.has(key)) {
      doors.set(key, { x: a.x, y: a.y, dir, open: false });
      doorEdges.push(key);
    }
  }

  // Seal any braided loop that would let the keeper stroll around a gate:
  // while a gate-free route to the beacon exists, wall off one loop edge
  // on it (never a solution edge), so a brass key is truly required.
  if (doors.size > 0) {
    const solutionEdgeSet = new Set();
    for (let i = 0; i + 1 < solution.length; i++) {
      const a = solution[i];
      const b = solution[i + 1];
      const dir = DIRS.findIndex((d) => a.x + d.dx === b.x && a.y + d.dy === b.y);
      solutionEdgeSet.add(edgeKey(cols, a.x, a.y, dir));
    }
    for (let guard = 0; guard < 64; guard++) {
      const search = bfsDistances(maze, cols, rows, start.x, start.y, new Set(doors.keys()));
      if (search.dist[cellIndex(cols, exit.x, exit.y)] === -1) break;
      const bypass = pathFromParents(search.parent, cols, cellIndex(cols, exit.x, exit.y));
      let sealed = false;
      for (let i = 0; i + 1 < bypass.length && !sealed; i++) {
        const a = bypass[i];
        const b = bypass[i + 1];
        const dir = DIRS.findIndex((d) => a.x + d.dx === b.x && a.y + d.dy === b.y);
        const edge = edgeKey(cols, a.x, a.y, dir);
        if (solutionEdgeSet.has(edge) || doors.has(edge)) continue;
        maze.walls[cellIndex(cols, a.x, a.y)] |= DIRS[dir].bit;
        maze.walls[cellIndex(cols, b.x, b.y)] |= DIRS[dir].opposite;
        const at = maze.loopEdges.indexOf(edge);
        if (at !== -1) maze.loopEdges.splice(at, 1);
        sealed = true;
      }
      if (!sealed) break;
    }
  }

  // Each key hides in a dead end reachable WITHOUT crossing its own gate,
  // so the level is always solvable in order.
  const taken = new Set([cellIndex(cols, start.x, start.y), cellIndex(cols, exit.x, exit.y)]);
  const keys = [];
  // Every key must be reachable with EVERY gate shut: a loop can slip a
  // key beyond a later gate, which would deadlock the run.
  const allDoorsShut = new Set(doorEdges);
  for (const doorEdge of doorEdges) {
    const reach = bfsDistances(maze, cols, rows, start.x, start.y, allDoorsShut);
    let pick = null;
    let pickScore = -1;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const idx = cellIndex(cols, x, y);
        if (taken.has(idx) || reach.dist[idx] < 4) continue;
        const deadEndBonus = openDegree(maze.walls, cols, x, y) === 1 ? 1000 : 0;
        const score = deadEndBonus + reach.dist[idx] + rng() * 6;
        if (score > pickScore) { pickScore = score; pick = { x, y }; }
      }
    }
    if (pick) {
      keys.push({ x: pick.x, y: pick.y, taken: false });
      taken.add(cellIndex(cols, pick.x, pick.y));
    }
  }

  // Sluice gates close braided loops; their wheel re-routes the garden.
  // They never sit on the solution, so toggling can help but never trap.
  const solutionEdges = new Set();
  for (let i = 0; i + 1 < solution.length; i++) {
    const a = solution[i];
    const b = solution[i + 1];
    const dir = DIRS.findIndex((d) => a.x + d.dx === b.x && a.y + d.dy === b.y);
    solutionEdges.add(edgeKey(cols, a.x, a.y, dir));
  }
  const sluices = new Map(); // edgeKey -> {x,y,dir,open}
  const loopChoices = maze.loopEdges.filter((e) => !solutionEdges.has(e) && !doors.has(e));
  for (let i = 0; i < Math.min(spec.sluices, loopChoices.length); i++) {
    const edge = loopChoices[Math.floor(rng() * loopChoices.length)];
    if (sluices.has(edge)) continue;
    const [aIdx] = edge.split(':').map(Number);
    const ax = aIdx % cols;
    const ay = Math.floor(aIdx / cols);
    const dir = DIRS.findIndex((d) =>
      inBounds(cols, rows, ax + d.dx, ay + d.dy) &&
      edgeKey(cols, ax, ay, DIRS.indexOf(d)) === edge);
    sluices.set(edge, { x: ax, y: ay, dir, open: false });
  }
  // A shut sluice must never seal off a key or the beacon: drop any sluice
  // whose closed channel would strand them (sealed loops can make a loop
  // edge load-bearing, so this is checked, not assumed).
  for (const edge of [...sluices.keys()]) {
    const shut = new Set(sluices.keys());
    const keySearch = bfsDistances(maze, cols, rows, start.x, start.y,
      new Set([...doors.keys(), ...shut]));
    const exitSearch = bfsDistances(maze, cols, rows, start.x, start.y, shut);
    const keysOk = keys.every((k) => keySearch.dist[cellIndex(cols, k.x, k.y)] !== -1);
    const exitOk = exitSearch.dist[cellIndex(cols, exit.x, exit.y)] !== -1;
    if (!keysOk || !exitOk) sluices.delete(edge);
  }
  const wheels = [];
  if (sluices.size > 0) {
    const spots = shuffledCells(cols, rows, rng, (x, y) =>
      !taken.has(cellIndex(cols, x, y)) && fromStart.dist[cellIndex(cols, x, y)] > 5);
    if (spots.length > 0) {
      wheels.push({ x: spots[0].x, y: spots[0].y });
      taken.add(cellIndex(cols, spots[0].x, spots[0].y));
    }
  }

  const scatter = (count, minDist) => {
    const spots = shuffledCells(cols, rows, rng, (x, y) =>
      !taken.has(cellIndex(cols, x, y)) && fromStart.dist[cellIndex(cols, x, y)] >= minDist);
    const placed = [];
    for (const spot of spots) {
      if (placed.length >= count) break;
      if (placed.some((p) => Math.abs(p.x - spot.x) + Math.abs(p.y - spot.y) < 3)) continue;
      placed.push({ x: spot.x, y: spot.y, taken: false });
      taken.add(cellIndex(cols, spot.x, spot.y));
    }
    return placed;
  };

  const level = {
    spec, cols, rows, maze, start, exit, solution,
    doors, keys, sluices, wheels,
    moths: scatter(spec.moths, 3),
    flasks: scatter(spec.flasks, 6),
    keeper: { x: start.x, y: start.y, px: start.x, py: start.y, facing: 1, moving: null, bump: null },
    explored: new Uint8Array(cols * rows),
    trail: [{ x: start.x, y: start.y }],
    steps: 0,
    backtracks: 0,
    seconds: 0,
    started: false,
    oil: 100,
    keysHeld: 0,
    keysUsed: 0,
    mothsCaught: 0,
    parSteps: solution.length - 1,
    parSeconds: Math.max(20, (solution.length - 1) * 0.55),
    walkQueue: [],
    wonAt: null,
  };
  run.level = level;
  run.levelIndex = levelIndex;
  run.phase = 'playing';
  revealAround(level, start.x, start.y);
  return level;
}

export function revealAround(level, cx, cy) {
  const r = TUNING.mapRevealRadius;
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (!inBounds(level.cols, level.rows, x, y)) continue;
      if (Math.abs(x - cx) + Math.abs(y - cy) <= r + 1) {
        level.explored[cellIndex(level.cols, x, y)] = 1;
      }
    }
  }
}

export function exploredRatio(level) {
  let seen = 0;
  for (const v of level.explored) seen += v;
  return seen / level.explored.length;
}

// Why the keeper cannot step that way, or null when the way is open.
// A locked gate with a key in hand is passable: tryStep spends the key.
export function stepBlocker(level, x, y, dirIndex) {
  const d = DIRS[dirIndex];
  const nx = x + d.dx;
  const ny = y + d.dy;
  if (!inBounds(level.cols, level.rows, nx, ny)) return 'wall';
  if (level.maze.walls[cellIndex(level.cols, x, y)] & d.bit) return 'wall';
  const edge = edgeKey(level.cols, x, y, dirIndex);
  const door = level.doors.get(edge);
  if (door && !door.open) return level.keysHeld > 0 ? null : 'locked';
  const sluice = level.sluices.get(edge);
  if (sluice && !sluice.open) return 'sluice';
  return null;
}

export function blockedEdges(level, forPathfinding) {
  const blocked = new Set();
  for (const [edge, door] of level.doors) {
    if (!door.open && !(forPathfinding && level.keysHeld > 0)) blocked.add(edge);
  }
  for (const [edge, sluice] of level.sluices) {
    if (!sluice.open) blocked.add(edge);
  }
  return blocked;
}

// Route for click-to-move: shortest open path, or the closest reachable
// cell toward an unreachable click, so a click always does something kind.
export function routeTo(level, tx, ty) {
  const { keeper } = level;
  const search = bfsDistances(level.maze, level.cols, level.rows, keeper.x, keeper.y, blockedEdges(level, true));
  let target = cellIndex(level.cols, tx, ty);
  if (search.dist[target] === -1) {
    let bestDist = Infinity;
    for (let y = 0; y < level.rows; y++) {
      for (let x = 0; x < level.cols; x++) {
        const idx = cellIndex(level.cols, x, y);
        if (search.dist[idx] === -1) continue;
        const gap = Math.abs(x - tx) + Math.abs(y - ty);
        if (gap < bestDist) { bestDist = gap; target = idx; }
      }
    }
  }
  const path = pathFromParents(search.parent, level.cols, target);
  return path.slice(1); // drop the cell we stand on
}

// Attempt one step. Returns a cue word for sound/particles, or null.
export function tryStep(run, dirIndex) {
  const level = run.level;
  const { keeper } = level;
  if (keeper.moving || run.phase !== 'playing') return null;
  keeper.facing = dirIndex;
  const blocker = stepBlocker(level, keeper.x, keeper.y, dirIndex);
  if (blocker) {
    keeper.bump = { dir: dirIndex, t: 0 };
    if (blocker === 'locked') setToast(run, 'A tide-gate. It wants a brass key.');
    if (blocker === 'sluice') setToast(run, 'A closed sluice. Find its wheel.');
    run.events.push({ type: blocker === 'wall' ? 'bump' : 'locked', x: keeper.x, y: keeper.y });
    return blocker;
  }
  const d = DIRS[dirIndex];
  const edge = edgeKey(level.cols, keeper.x, keeper.y, dirIndex);
  const door = level.doors.get(edge);
  if (door && !door.open) {
    door.open = true;
    level.keysHeld--;
    level.keysUsed++;
    setToast(run, 'The brass key turns. The tide-gate swings wide.');
    run.events.push({ type: 'door', x: keeper.x + d.dx / 2, y: keeper.y + d.dy / 2 });
  }
  keeper.moving = {
    fromX: keeper.x, fromY: keeper.y,
    toX: keeper.x + d.dx, toY: keeper.y + d.dy, t: 0,
  };
  level.started = true;
  return 'step';
}

function arriveAt(run, x, y) {
  const level = run.level;
  const prev = level.trail[level.trail.length - 1];
  const beforePrev = level.trail[level.trail.length - 2];
  level.steps++;
  if (beforePrev && beforePrev.x === x && beforePrev.y === y) level.backtracks++;
  if (!prev || prev.x !== x || prev.y !== y) level.trail.push({ x, y });
  revealAround(level, x, y);
  run.events.push({ type: 'step', x, y });

  for (const key of level.keys) {
    if (!key.taken && key.x === x && key.y === y) {
      key.taken = true;
      level.keysHeld++;
      setToast(run, 'Brass key in hand. Somewhere, a gate is waiting.');
      run.events.push({ type: 'key', x, y });
    }
  }
  for (const moth of level.moths) {
    if (!moth.taken && moth.x === x && moth.y === y) {
      moth.taken = true;
      level.mothsCaught++;
      level.oil = Math.min(100, level.oil + TUNING.mothOil);
      run.events.push({ type: 'moth', x, y });
    }
  }
  for (const flask of level.flasks) {
    if (!flask.taken && flask.x === x && flask.y === y) {
      flask.taken = true;
      level.oil = Math.min(100, level.oil + TUNING.flaskOil);
      setToast(run, 'Lamp oil. The light breathes out again.');
      run.events.push({ type: 'flask', x, y });
    }
  }
  for (const wheel of level.wheels) {
    if (wheel.x === x && wheel.y === y) {
      let opened = 0;
      for (const sluice of level.sluices.values()) {
        sluice.open = !sluice.open;
        if (sluice.open) opened++;
      }
      setToast(run, opened > 0
        ? 'The sluice wheel groans — new water, new routes.'
        : 'The sluice wheel groans — the channels close.');
      run.events.push({ type: 'wheel', x, y });
      level.walkQueue = [];
    }
  }
  // A dead end you can feel: the hedge sighs and the light pulls in.
  if (openDegree(level.maze.walls, level.cols, x, y) === 1 &&
      !(x === level.exit.x && y === level.exit.y)) {
    run.events.push({ type: 'deadend', x, y });
  }
  if (x === level.exit.x && y === level.exit.y) {
    run.phase = 'won';
    level.wonAt = level.seconds;
    run.levelsCleared = Math.max(run.levelsCleared, run.levelIndex + 1);
    run.totalMoths += level.mothsCaught;
    run.totalScore += levelScore(level);
    run.events.push({ type: 'win', x, y });
  }
}

export function levelScore(level) {
  const raw =
    level.mothsCaught * TUNING.mothScore +
    level.keysUsed * TUNING.keyScore +
    Math.round(exploredRatio(level) * 300) -
    level.steps * TUNING.stepPenalty -
    Math.floor(level.seconds) * TUNING.secondPenalty -
    level.backtracks * TUNING.backtrackPenalty +
    (level.wonAt !== null ? 500 : 0);
  return Math.max(0, raw);
}

export function setToast(run, text, nowMs = performance.now()) {
  run.toast = text;
  run.toastUntil = nowMs + 3400;
}

// Advance timers, oil and the walking tween. dtMs is real elapsed time.
export function updateWorld(run, dtMs, nowMs) {
  const level = run.level;
  if (!level || run.phase !== 'playing') return;
  const dt = dtMs / 1000;
  if (level.started) {
    level.seconds += dt;
    level.oil = Math.max(0, level.oil - (100 / level.spec.oilSeconds) * dt);
  }
  const { keeper } = level;
  if (keeper.bump) {
    keeper.bump.t += dtMs / TUNING.bumpMs;
    if (keeper.bump.t >= 1) keeper.bump = null;
  }
  if (keeper.moving) {
    keeper.moving.t += dtMs / TUNING.stepMs;
    const t = Math.min(1, keeper.moving.t);
    const ease = t * t * (3 - 2 * t);
    keeper.px = keeper.moving.fromX + (keeper.moving.toX - keeper.moving.fromX) * ease;
    keeper.py = keeper.moving.fromY + (keeper.moving.toY - keeper.moving.fromY) * ease;
    if (t >= 1) {
      keeper.x = keeper.moving.toX;
      keeper.y = keeper.moving.toY;
      keeper.px = keeper.x;
      keeper.py = keeper.y;
      keeper.moving = null;
      arriveAt(run, keeper.x, keeper.y);
    }
  } else if (level.walkQueue.length > 0) {
    const next = level.walkQueue[0];
    const dir = DIRS.findIndex((d) => keeper.x + d.dx === next.x && keeper.y + d.dy === next.y);
    if (dir === -1) level.walkQueue = [];
    else if (tryStep(run, dir) === 'step') level.walkQueue.shift();
    else level.walkQueue = [];
  }
  if (run.toast && nowMs > run.toastUntil) run.toast = '';
}
