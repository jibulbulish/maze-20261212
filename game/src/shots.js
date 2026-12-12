// Deterministic screenshot scenes, reached with a URL hash like #shot=cover.
// One job: put the real game into a real, honestly-played state — the
// autoplayer below walks the actual corridors with the actual rules
// (fetching keys before gates), so a screenshot can never show a state
// the game itself could not reach. Normal play never loads a scene.

import { DIRS } from './config.js';
import { startLevel, tryStep, updateWorld, routeTo, setToast } from './world.js';

export function shotNameFromHash() {
  const match = /shot=([a-z]+)/.exec(window.location.hash || '');
  return match ? match[1] : null;
}

// Walk one genuine step toward a target cell, waiting out the tween.
function walkStepToward(run, tx, ty, clock) {
  const level = run.level;
  const route = routeTo(level, tx, ty);
  if (route.length === 0) return false;
  const next = route[0];
  const dir = DIRS.findIndex(
    (d) => level.keeper.x + d.dx === next.x && level.keeper.y + d.dy === next.y);
  if (dir === -1) return false;
  if (tryStep(run, dir) !== 'step') return false;
  clock.now += 480; // a human pace: the ledger clock must look earned
  updateWorld(run, 480, clock.now);
  run.events.length = 0;
  return true;
}

// Play honestly until `done(level)` or the step budget runs out: head for
// the exit, detouring to a brass key whenever a shut gate blocks the way.
export function autoplay(run, done, maxSteps = 3000) {
  const clock = { now: performance.now() };
  for (let i = 0; i < maxSteps && run.phase === 'playing'; i++) {
    const level = run.level;
    if (done(level)) break;
    const route = routeTo(level, level.exit.x, level.exit.y);
    const reachesExit = route.length > 0 &&
      route[route.length - 1].x === level.exit.x &&
      route[route.length - 1].y === level.exit.y;
    if (!reachesExit) {
      const key = level.keys.find((k) => {
        if (k.taken) return false;
        const r = routeTo(level, k.x, k.y);
        return r.length > 0 && r[r.length - 1].x === k.x && r[r.length - 1].y === k.y;
      });
      if (key && walkStepToward(run, key.x, key.y, clock)) continue;
    }
    if (!walkStepToward(run, level.exit.x, level.exit.y, clock)) break;
  }
  return run;
}

export function applyShotScene(run, name) {
  if (name === 'title') {
    startLevel(run, 2);
    autoplay(run, (level) => level.steps >= 26);
    run.phase = 'title';
    run.toast = '';
    return true;
  }
  if (name === 'cover') {
    // Level 2 mid-run: gate opened, map half inked, moths in the ledger.
    startLevel(run, 1);
    autoplay(run, (level) =>
      (level.keysUsed >= 1 && level.mothsCaught >= 1 && level.steps >= Math.floor(level.parSteps * 0.5)) ||
      level.steps >= Math.floor(level.parSteps * 0.92));
    setToast(run, 'The brass key turns. The tide-gate swings wide.', performance.now() + 60000);
    return true;
  }
  if (name === 'sluice') {
    // Level 3: walk to the sluice wheel and turn it, then keep going.
    startLevel(run, 2);
    const wheel = run.level.wheels[0];
    if (wheel) {
      const clock = { now: performance.now() };
      for (let i = 0; i < 600 && run.phase === 'playing'; i++) {
        const level = run.level;
        if (level.keeper.x === wheel.x && level.keeper.y === wheel.y) break;
        const key = level.keys.find((k) => !k.taken);
        const route = routeTo(level, wheel.x, wheel.y);
        const reaches = route.length > 0 &&
          route[route.length - 1].x === wheel.x && route[route.length - 1].y === wheel.y;
        if (!reaches && key) { if (!walkStepToward(run, key.x, key.y, clock)) break; }
        else if (!walkStepToward(run, wheel.x, wheel.y, clock)) break;
      }
    }
    autoplay(run, (level) =>
      (level.mothsCaught >= 1 && level.steps >= Math.floor(level.parSteps * 0.7)) ||
      level.steps >= Math.floor(level.parSteps * 0.92));
    setToast(run, 'The sluice wheel groans — new water, new routes.', performance.now() + 60000);
    return true;
  }
  if (name === 'won') {
    startLevel(run, 3);
    autoplay(run, () => false);
    run.toast = '';
    return run.phase === 'won';
  }
  return false;
}
