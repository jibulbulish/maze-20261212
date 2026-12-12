// Tidewick — shared constants: canvas geometry, palette, level table, tuning.
// One job: every number and colour the other modules agree on lives here.

export const VIEW_W = 1280;
export const VIEW_H = 720;

// The maze square on the left; the keeper's ledger (HUD + map) on the right.
export const MAZE_X = 28;
export const MAZE_Y = 28;
export const MAZE_SIZE = 664;
export const PANEL_X = 724;
export const PANEL_W = VIEW_W - PANEL_X - 28;

export const GAME_TITLE = 'TIDEWICK';
export const GAME_SUBTITLE = 'the drowned lantern maze';

export const PALETTE = {
  night: '#0a1622',
  nightDeep: '#060e17',
  panel: '#122636',
  panelEdge: '#35617a',
  parchment: '#e8d9b0',
  parchmentDim: '#c3b088',
  ink: '#f6ecd2',
  inkDim: '#aec6cf',
  floorA: '#1d465e',
  floorB: '#183c50',
  floorWet: '#256078',
  hedge: '#26734f',
  hedgeDark: '#15452f',
  hedgeLeaf: '#3aa06a',
  hedgeLeafHi: '#7adca2',
  stone: '#3d657d',
  gold: '#f4c542',
  goldHi: '#ffedb0',
  beacon: '#ffd75e',
  beaconCore: '#fff8e2',
  keeperCloak: '#e05a3f',
  keeperCloakDark: '#a83e2a',
  keeperSkin: '#f6cf9f',
  moth: '#aef2d8',
  water: '#2e7ea6',
  danger: '#e86a5a',
  mapBg: '#e8d9b0',
  mapWall: '#4a5d3a',
  mapFloor: '#f4eac6',
  mapTrail: '#c98a3d',
};

// Levels grow for a reason: bigger hedges, then gates, then sluices, then
// tighter oil. Past the table the garden keeps growing procedurally.
export const LEVELS = [
  { name: 'The Shallow Rows', cols: 13, rows: 13, doors: 0, sluices: 0, moths: 6, flasks: 1, braid: 0.06, oilSeconds: 150 },
  { name: 'Brasswater Gate', cols: 17, rows: 15, doors: 1, sluices: 0, moths: 8, flasks: 2, braid: 0.08, oilSeconds: 170 },
  { name: 'The Sluice Garden', cols: 19, rows: 17, doors: 1, sluices: 1, moths: 10, flasks: 2, braid: 0.10, oilSeconds: 180 },
  { name: 'Eelgrass Hollow', cols: 23, rows: 19, doors: 2, sluices: 1, moths: 12, flasks: 3, braid: 0.11, oilSeconds: 200 },
  { name: 'The Drowned Beacon', cols: 27, rows: 21, doors: 2, sluices: 2, moths: 14, flasks: 3, braid: 0.12, oilSeconds: 220 },
];

export function levelSpec(levelIndex) {
  if (levelIndex < LEVELS.length) return LEVELS[levelIndex];
  const extra = levelIndex - LEVELS.length + 1;
  return {
    name: 'The Endless Tide ' + extra,
    cols: Math.min(35, 27 + extra * 2),
    rows: Math.min(27, 21 + extra * 2),
    doors: 2 + (extra % 2),
    sluices: 2,
    moths: 14 + extra,
    flasks: 3,
    braid: 0.13,
    oilSeconds: 220 + extra * 10,
  };
}

export const TUNING = {
  stepMs: 116,          // one cell of walking (snappy, still readable)
  bumpMs: 90,           // wall-bump recoil
  sightBase: 3.1,       // lantern radius in cells at empty oil
  sightOilBonus: 2.6,   // extra radius at full oil
  mapRevealRadius: 2,   // cells inked onto the map around the keeper
  mothOil: 7,
  flaskOil: 38,
  mothScore: 150,
  keyScore: 100,
  flaskScore: 60,
  stepPenalty: 1,
  secondPenalty: 2,
  backtrackPenalty: 4,  // a wrong turn costs: retracing your steps stings
};

export const DIRS = [
  { name: 'north', dx: 0, dy: -1, bit: 1, opposite: 4 },
  { name: 'east', dx: 1, dy: 0, bit: 2, opposite: 8 },
  { name: 'south', dx: 0, dy: 1, bit: 4, opposite: 1 },
  { name: 'west', dx: -1, dy: 0, bit: 8, opposite: 2 },
];

export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m + ':' + String(s).padStart(2, '0');
}

export function rankFor(stats) {
  // S/A/B/C from how close the run came to the true shortest route.
  const stepRatio = stats.parSteps > 0 ? stats.steps / stats.parSteps : 9;
  const timeRatio = stats.parSeconds > 0 ? stats.seconds / stats.parSeconds : 9;
  const strain = stepRatio * 0.65 + timeRatio * 0.35;
  if (strain <= 1.25) return { grade: 'S', word: 'Tidewalker' };
  if (strain <= 1.7) return { grade: 'A', word: 'Lanternbearer' };
  if (strain <= 2.4) return { grade: 'B', word: 'Hedgewise' };
  return { grade: 'C', word: 'Still Dry-ish' };
}
