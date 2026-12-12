// Boot and the frame loop.
// One job: wire input, world, render and audio together — held keys keep
// the keeper walking, world events become sound and sparkles, and the
// title / pause / win flow advances on confirm.

import { VIEW_W, VIEW_H } from './config.js';
import { createRun, startLevel, tryStep, updateWorld, routeTo } from './world.js';
import { drawFrame, cellAtPoint, spawnParticles } from './render.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { shotNameFromHash, applyShotScene } from './shots.js';

const canvas = document.getElementById('game');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const ctx = canvas.getContext('2d');

const seedParam = /seed=([a-z0-9-]+)/i.exec(window.location.hash || '');
const run = createRun(seedParam ? seedParam[1] : 'tidewick-' + Math.floor(Math.random() * 1e9));
const audio = createAudio();
const fx = { now: 0, dt: 0, shake: 0, deadendPulse: 0, muted: false, scorePop: 0, winBurstAt: 0 };

startLevel(run, 0);
run.phase = 'title';

const shot = shotNameFromHash();
if (shot) {
  run.seedText = 'tidewick-shots';
  applyShotScene(run, shot);
}

function confirm() {
  audio.unlock();
  if (run.phase === 'title') {
    startLevel(run, 0);
    audio.play('start');
  } else if (run.phase === 'won') {
    startLevel(run, run.levelIndex + 1);
    audio.play('start');
  } else if (run.phase === 'paused') {
    run.phase = 'playing';
  }
}

const input = createInput(canvas, {
  onDirection(dir) {
    audio.unlock();
    if (run.phase === 'title' || run.phase === 'won') { confirm(); return; }
    if (run.phase !== 'playing') return;
    run.level.walkQueue = [];
    tryStep(run, dir);
  },
  onConfirm: confirm,
  onPause() {
    if (run.phase === 'playing') run.phase = 'paused';
    else if (run.phase === 'paused') run.phase = 'playing';
  },
  onRestart() {
    if (run.phase === 'playing' || run.phase === 'paused') {
      startLevel(run, run.levelIndex);
      input.clearHeld();
    }
  },
  onMute() {
    audio.unlock();
    fx.muted = audio.toggleMute();
  },
  onNext() {
    if (run.phase === 'won') confirm();
  },
  onPointerDown() {
    audio.unlock();
  },
  onTap(point) {
    audio.unlock();
    if (run.phase === 'title' || run.phase === 'won' || run.phase === 'paused') {
      confirm();
      return;
    }
    if (run.phase !== 'playing') return;
    const cell = cellAtPoint(run.level, point.x, point.y);
    if (cell) run.level.walkQueue = routeTo(run.level, cell.x, cell.y);
  },
});

function drainEvents() {
  for (const event of run.events) {
    audio.play(event.type);
    if (event.type === 'bump' || event.type === 'locked') {
      fx.shake = 5;
      // Hedge leaves shake loose where the keeper walked into the wall.
      spawnParticles('bump', event.x, event.y, 9);
    }
    if (event.type === 'deadend') {
      fx.deadendPulse = 1;
      spawnParticles('deadend', event.x, event.y, 10);
    }
    if (['moth', 'key', 'door', 'flask', 'wheel'].includes(event.type)) {
      spawnParticles(event.type, event.x, event.y, event.type === 'door' ? 26 : 16);
      fx.scorePop = 1; // the SCORE ledger number jumps, then settles
    }
    if (event.type === 'win') spawnParticles('win', event.x, event.y, 90);
    if (event.type === 'step') spawnParticles('step', event.x, event.y, 2);
  }
  run.events.length = 0;
}

let lastMs = performance.now();
function frame(nowMs) {
  const dtMs = Math.min(80, nowMs - lastMs);
  lastMs = nowMs;
  fx.now = shot ? 123456 : nowMs; // screenshot scenes render one fixed instant
  fx.dt = shot ? 0 : dtMs / 1000;
  if (!shot) {
    // Holding a direction keeps walking, cell after cell.
    if (run.phase === 'playing' && !run.level.keeper.moving && run.level.walkQueue.length === 0) {
      const held = input.heldDirection();
      if (held !== null) tryStep(run, held);
    }
    updateWorld(run, dtMs, nowMs);
    drainEvents();
    fx.shake = Math.max(0, fx.shake - dtMs * 0.03);
    fx.deadendPulse = Math.max(0, fx.deadendPulse - dtMs / 900);
    fx.scorePop = Math.max(0, fx.scorePop - dtMs / 380);
    // The lit beacon keeps celebrating while the win card is up.
    if (run.phase === 'won' && nowMs > fx.winBurstAt) {
      fx.winBurstAt = nowMs + 850;
      spawnParticles('win', run.level.exit.x, run.level.exit.y, 26);
    }
  }
  drawFrame(ctx, run, fx);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// A small handle for play-testing in a browser console; harmless in play.
window.__tidewick = { run, startLevel, tryStep, routeTo };
