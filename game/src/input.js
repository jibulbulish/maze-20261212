// Keyboard and mouse, translated into intentions.
// One job: arrows/WASD (held = keep walking), click-to-move with real
// pathfinding, tap/swipe for touch, and the pause/restart/mute keys.
// It never touches the world directly; main.js applies what it reports.

const KEY_DIRS = {
  ArrowUp: 0, KeyW: 0,
  ArrowRight: 1, KeyD: 1,
  ArrowDown: 2, KeyS: 2,
  ArrowLeft: 3, KeyA: 3,
};

export function createInput(canvas, hooks) {
  const held = []; // direction stack, most recent last
  let swipeStart = null;

  function pressDir(dir) {
    if (!held.includes(dir)) held.push(dir);
    hooks.onDirection(dir);
  }
  function releaseDir(dir) {
    const at = held.indexOf(dir);
    if (at !== -1) held.splice(at, 1);
  }

  window.addEventListener('keydown', (event) => {
    if (event.repeat && KEY_DIRS[event.code] === undefined) return;
    const dir = KEY_DIRS[event.code];
    if (dir !== undefined) {
      event.preventDefault();
      pressDir(dir);
      return;
    }
    if (event.code === 'Space' || event.code === 'Enter') {
      event.preventDefault();
      hooks.onConfirm();
    } else if (event.code === 'KeyP' || event.code === 'Escape') hooks.onPause();
    else if (event.code === 'KeyR') hooks.onRestart();
    else if (event.code === 'KeyM') hooks.onMute();
    else if (event.code === 'KeyN') hooks.onNext();
  });

  window.addEventListener('keyup', (event) => {
    const dir = KEY_DIRS[event.code];
    if (dir !== undefined) releaseDir(dir);
  });
  window.addEventListener('blur', () => { held.length = 0; });

  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  canvas.addEventListener('pointerdown', (event) => {
    const point = canvasPoint(event);
    swipeStart = { ...point, time: performance.now() };
    hooks.onPointerDown(point);
  });

  canvas.addEventListener('pointerup', (event) => {
    const point = canvasPoint(event);
    if (swipeStart) {
      const dx = point.x - swipeStart.x;
      const dy = point.y - swipeStart.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 42) {
        // A swipe walks one step that way; a tap paths to the tapped cell.
        const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
        pressDir(dir);
        releaseDir(dir);
        swipeStart = null;
        return;
      }
    }
    swipeStart = null;
    hooks.onTap(point);
  });

  return {
    // The direction the player is currently holding, if any.
    heldDirection() {
      return held.length > 0 ? held[held.length - 1] : null;
    },
    clearHeld() { held.length = 0; },
  };
}
