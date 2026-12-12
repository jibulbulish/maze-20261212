[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/jibulbulish/maze-20261212/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/jibulbulish/maze-20261212/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

# Tidewick — the drowned lantern maze

The flood took the garden paths. You keep the lantern.

**Tidewick** is an original maze game about a lantern-keeper relighting
beacons in a flooded hedge garden at night. The beacon's light column is
always visible over the hedges — the way out is never hidden, reaching it
is the puzzle. Your parchment map inks itself in as you explore, your
lantern oil is always draining, and every wrong turn you retrace costs
score.

## How to play

- **Walk:** arrow keys or WASD (hold to keep walking), or **click any
  corridor** and the keeper paths there. Tap and swipe work too.
- **Chart the garden:** corridors you have seen stay lit dimly and are
  inked onto the parchment map, with your own trail in ochre. The EXIT
  star is always charted.
- **Brass keys & tide-gates:** iron gates sit on the true route. Each key
  hides in a dead end reachable before its gate — detour, fetch, unlock.
- **Sluice wheels:** turning a wheel opens or closes water channels in
  the braided loops, re-routing the garden mid-run.
- **Glow-moths & lamp oil:** moths (+150) and oil flasks refill the
  lantern. Let the oil die and your sight shrinks to a candle's reach.
- **The ledger:** every run is timed and counted — time, steps vs par,
  score, keys, moths, oil, and percent of map charted. Retracing a wrong
  turn stings: backtracks cost extra.
- **Levels:** five named gardens grow harder for a reason (bigger hedges,
  then gates, then sluices, then tighter oil), then the Endless Tide
  keeps growing. Each beacon lit earns a rank: S Tidewalker, A
  Lanternbearer, B Hedgewise, C Still Dry-ish.
- **Keys:** `P`/`Esc` pause, `R` restart level, `M` mute, `Space` confirm.

All art is drawn in code on a canvas; all sound is synthesised with
WebAudio (wet footsteps, hedge bumps, brass, water, the beacon chord).
No network requests, no external assets, no build step.

## Run it

```sh
node serve.ts            # play at http://localhost:8080
```

Hand-in (copies `game/` + `screenshots/` and writes `dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshot scenes are deterministic and honestly played by an autoplayer
through the real rules: open `game/index.html#shot=cover` (also `sluice`,
`title`, `won`); see `shots.json`.

## Layout

- `main.ts` — hand-in program; copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json` via the kit library.
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged.
- `game/index.html` — the page; loads `game/src/main.js`.
- `game/src/config.js` — geometry, palette, level table, tuning, ranks.
- `game/src/random.js` — seeded RNG, maze carving/braiding, BFS routing.
- `game/src/world.js` — level building (gates, keys, sluices) and rules:
  movement, pickups, oil, timer, steps, score, win.
- `game/src/render.js` — all drawing: hedges, lantern light, keeper,
  beacon, parchment map, HUD ledger, overlays, particles.
- `game/src/input.js` — keyboard (held = keep walking), click-to-move,
  tap/swipe, pause/restart/mute.
- `game/src/audio.js` — synthesised WebAudio cues and tide-pad ambience.
- `game/src/main.js` — boot and frame loop wiring it all together.
- `game/src/shots.js` — deterministic screenshot scenes via URL hash.
- `screenshots/` — four real renders of the game, cover first.
- `serve.ts` — tiny static server for local play.

MIT licensed; see `LICENSE`.

<sub>Entered on [make.fun](https://make.fun/?ref=b3dk6mxs&utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
