/*
 * The 15 levels as data. Each level is a spawn recipe for the three-lane spawner
 * (see lanes.ts) plus the enemy tower and its red waves. Sim coordinates: x in
 * -4.5..4.5 across the lanes, y from the cannon line (0) to the tower (16.6).
 */

import { DIFFICULTY, type Difficulty, type MobId } from './config';
import type { Recipe } from './lanes';
import { SCORE } from './scoring';

export interface TrickleDef {
  kind: MobId;
  every: number;
  count: number;
  /** First spawn time (s after the spawn delay). */
  start?: number;
}

export interface WaveDef {
  at: number;
  kind: MobId;
  count: number;
  /** Spawn lane index into LevelDef.lanes; default random per wave. */
  lane?: number;
}

export interface LevelDef {
  /** 0-based index. */
  id: number;
  world: number;
  name: string;
  tip: string;
  towerHp: number;
  shield?: number;
  /** Par time (s) on Normal; finishing under par earns the speed bonus. */
  par: number;
  /** Lane spawner recipe; null for an empty lane (tests). */
  recipe: Recipe | null;
  /** Red spawn x positions in front of the tower. */
  lanes: readonly number[];
  redSpeed?: number;
  trickle: readonly TrickleDef[];
  waves: readonly WaveDef[];
  /** Waves repeat with this period (s); 0 = once. */
  waveLoop: number;
  loot: { gold: number; bricks: number };
}

export const WORLDS = [
  { name: 'Meadow', blurb: 'Learn to aim, multiply and break blocks.' },
  { name: 'Canyon', blurb: 'Faster lanes, splitters and shrink fields.' },
  { name: 'Fortress', blurb: 'Blades, twin flanks and shielded towers.' },
] as const;

const L = -3;
const C = 0;
const R = 3;

export const LEVELS: readonly LevelDef[] = [
  // ---- World 1: Meadow ----
  {
    id: 0, world: 0, name: 'First Volley', tip: 'Hold to fire, drag to aim. Shoot through the blue x gates!',
    towerHp: 500, par: 30,
    recipe: { rowEvery: 3.2, scroll: 0.9, weights: { mul: 2, empty: 2 }, mul: [2, 2], add: [5, 5], sub: [5, 5], div: [2, 2] },
    lanes: [C], trickle: [{ kind: 'pip', every: 4, count: 1 }], waves: [], waveLoop: 0,
    loot: { gold: 100, bricks: 10 },
  },
  {
    id: 1, world: 0, name: 'Plus Ultra', tip: '+ gates hand out bonus units until their pool runs dry.',
    towerHp: 700, par: 40,
    recipe: { rowEvery: 3, scroll: 0.95, weights: { mul: 2, add: 3, empty: 1.5 }, mul: [2, 2], add: [8, 16], sub: [5, 5], div: [2, 2] },
    lanes: [C], trickle: [{ kind: 'pip', every: 3, count: 2 }], waves: [], waveLoop: 0,
    loot: { gold: 120, bricks: 12 },
  },
  {
    id: 2, world: 0, name: 'Block Party', tip: 'Breaker blocks soak up units. Chip the number down to zero to smash through!',
    towerHp: 650, par: 50,
    recipe: {
      rowEvery: 3, scroll: 1, weights: { mul: 2, add: 2, sub: 1.5, div: 1, empty: 1 }, mul: [2, 2], add: [8, 16], sub: [4, 10], div: [2, 2],
      breakers: { first: 4, every: 11, hp: [12, 24] },
    },
    lanes: [C], trickle: [{ kind: 'pip', every: 2.5, count: 2 }],
    waves: [{ at: 12, kind: 'pip', count: 6 }, { at: 24, kind: 'pip', count: 6 }], waveLoop: 24,
    loot: { gold: 140, bricks: 14 },
  },
  {
    id: 3, world: 0, name: 'First Wave', tip: 'Waves are coming. Never let a red reach your cannon line!',
    towerHp: 700, par: 55,
    recipe: {
      rowEvery: 2.8, scroll: 1, weights: { mul: 2, add: 2, sub: 2, div: 1, empty: 1 }, mul: [2, 2], add: [10, 20], sub: [5, 12], div: [2, 3],
      breakers: { first: 6, every: 12, hp: [16, 30] },
    },
    lanes: [L, R], trickle: [{ kind: 'pip', every: 3, count: 1 }],
    waves: [{ at: 8, kind: 'pip', count: 10 }, { at: 18, kind: 'pip', count: 12 }, { at: 28, kind: 'knight', count: 3 }], waveLoop: 30,
    loot: { gold: 160, bricks: 16 },
  },
  {
    id: 4, world: 0, name: 'Granite Gus', tip: 'Fill the yellow meter, then release to launch Granite Gus!',
    towerHp: 900, par: 60,
    recipe: {
      rowEvery: 2.7, scroll: 1.05, weights: { mul: 2, add: 2, sub: 2, div: 1.2, empty: 0.8 }, mul: [2, 2], add: [12, 24], sub: [6, 14], div: [2, 3],
      breakers: { first: 5, every: 10, hp: [20, 36] },
    },
    lanes: [L, C, R], trickle: [{ kind: 'pip', every: 2.5, count: 1 }],
    waves: [{ at: 6, kind: 'pip', count: 12 }, { at: 15, kind: 'knight', count: 3 }, { at: 16, kind: 'pip', count: 8 }, { at: 25, kind: 'pip', count: 16 }], waveLoop: 25,
    loot: { gold: 180, bricks: 18 },
  },
  // ---- World 2: Canyon ----
  {
    id: 5, world: 1, name: 'Fast Lane', tip: 'The canyon lanes move faster. Read ahead!',
    towerHp: 1500, par: 60, redSpeed: 1.1,
    recipe: {
      rowEvery: 2.4, scroll: 1.3, weights: { mul: 2, add: 2, sub: 2, div: 1.2, empty: 0.6 }, mul: [2, 3], add: [12, 28], sub: [8, 16], div: [2, 3],
      breakers: { first: 5, every: 10, hp: [24, 44] },
    },
    lanes: [L, R], trickle: [{ kind: 'pip', every: 2.2, count: 1 }, { kind: 'ninja', every: 7, count: 2, start: 5 }],
    waves: [{ at: 10, kind: 'pip', count: 14 }, { at: 20, kind: 'ninja', count: 6 }], waveLoop: 20,
    loot: { gold: 220, bricks: 22 },
  },
  {
    id: 6, world: 1, name: 'Fork in the Road', tip: 'Splitter walls fork your stream inside a lane.',
    towerHp: 1800, par: 65, redSpeed: 1.1,
    recipe: {
      rowEvery: 2.4, scroll: 1.3, weights: { mul: 2, add: 2, sub: 2, div: 1.2, wall: 1.5, empty: 0.5 }, mul: [2, 3], add: [14, 30], sub: [8, 18], div: [2, 3],
      breakers: { first: 6, every: 11, hp: [28, 50] },
    },
    lanes: [L, R], trickle: [{ kind: 'pip', every: 2.2, count: 1 }],
    waves: [{ at: 8, kind: 'pip', count: 14 }, { at: 18, kind: 'knight', count: 4 }, { at: 26, kind: 'ninja', count: 8 }], waveLoop: 26,
    loot: { gold: 240, bricks: 24 },
  },
  {
    id: 7, world: 1, name: 'Shrink Ray', tip: 'Shrink fields make half-size, half-strength minis. Bats fly over them!',
    towerHp: 1600, par: 65, redSpeed: 1.15,
    recipe: {
      rowEvery: 2.3, scroll: 1.35, weights: { mul: 2, add: 2, sub: 1.6, div: 1, wall: 1, field: 1.5, empty: 0.4 }, mul: [2, 3], add: [14, 30], sub: [8, 18], div: [2, 3],
      breakers: { first: 5, every: 10, hp: [30, 54] },
    },
    lanes: [L, C, R], trickle: [{ kind: 'pip', every: 2, count: 1 }, { kind: 'bat', every: 6, count: 2, start: 4 }],
    waves: [{ at: 9, kind: 'pip', count: 16 }, { at: 19, kind: 'bat', count: 8 }, { at: 27, kind: 'knight', count: 4 }], waveLoop: 27,
    loot: { gold: 260, bricks: 26 },
  },
  {
    id: 8, world: 1, name: 'Rush Hour', tip: 'Faster reds and faster lanes. Keep the stream flowing.',
    towerHp: 2000, par: 70, redSpeed: 1.35,
    recipe: {
      rowEvery: 2.1, scroll: 1.5, weights: { mul: 2, add: 2, sub: 2, div: 1.2, wall: 1, field: 1, empty: 0.4 }, mul: [2, 3], add: [16, 32], sub: [10, 20], div: [2, 4],
      breakers: { first: 6, every: 10, hp: [32, 60] },
    },
    lanes: [L, C, R], trickle: [{ kind: 'ninja', every: 2.5, count: 1 }, { kind: 'pip', every: 2, count: 1 }],
    waves: [{ at: 8, kind: 'ninja', count: 10 }, { at: 16, kind: 'pip', count: 18 }, { at: 24, kind: 'ninja', count: 12 }], waveLoop: 24,
    loot: { gold: 280, bricks: 28 },
  },
  {
    id: 9, world: 1, name: 'Canyon Keep', tip: 'Everything the canyon has. Use your champions!',
    towerHp: 2300, par: 80, redSpeed: 1.2,
    recipe: {
      rowEvery: 2.1, scroll: 1.5, weights: { mul: 2, add: 2, sub: 2, div: 1.3, wall: 1, field: 1.2, empty: 0.3 }, mul: [2, 3], add: [18, 36], sub: [10, 22], div: [2, 4],
      breakers: { first: 5, every: 10, hp: [36, 66] },
    },
    lanes: [L, C, R], trickle: [{ kind: 'pip', every: 1.8, count: 1 }, { kind: 'bat', every: 6, count: 2 }],
    waves: [{ at: 8, kind: 'pip', count: 16 }, { at: 16, kind: 'knight', count: 5 }, { at: 22, kind: 'bat', count: 10 }, { at: 30, kind: 'bear', count: 2 }], waveLoop: 30,
    loot: { gold: 320, bricks: 32 },
  },
  // ---- World 3: Fortress ----
  {
    id: 10, world: 2, name: 'Blade Runner', tip: 'Blade bars pop units. Giants and champions shrug them off.',
    towerHp: 2000, par: 80, redSpeed: 1.2,
    recipe: {
      rowEvery: 2.2, scroll: 1.4, weights: { mul: 2, add: 2, sub: 1.5, div: 1, blade: 2, empty: 0.4 }, mul: [2, 3], add: [18, 36], sub: [10, 22], div: [2, 4],
      breakers: { first: 6, every: 10, hp: [40, 70] },
    },
    lanes: [L, C, R], trickle: [{ kind: 'pip', every: 1.8, count: 1 }, { kind: 'knight', every: 8, count: 1 }],
    waves: [{ at: 8, kind: 'pip', count: 18 }, { at: 18, kind: 'ninja', count: 10 }, { at: 28, kind: 'bear', count: 2 }], waveLoop: 28,
    loot: { gold: 340, bricks: 34 },
  },
  {
    id: 11, world: 2, name: 'Twin Flanks', tip: 'Reds come down both outer lanes. Watch both flanks!',
    towerHp: 1600, par: 90, redSpeed: 1.2,
    recipe: {
      rowEvery: 2.1, scroll: 1.45, weights: { mul: 2, add: 2, sub: 2, div: 1, blade: 1.5, wall: 1, empty: 0.3 }, mul: [2, 3], add: [18, 38], sub: [12, 24], div: [2, 4],
      breakers: { first: 5, every: 10, hp: [44, 76] },
    },
    lanes: [L, R], trickle: [{ kind: 'pip', every: 1.6, count: 1 }, { kind: 'ninja', every: 5, count: 2 }],
    waves: [
      { at: 8, kind: 'pip', count: 12, lane: 0 },
      { at: 12, kind: 'pip', count: 12, lane: 1 },
      { at: 20, kind: 'knight', count: 4, lane: 0 },
      { at: 22, kind: 'knight', count: 4, lane: 1 },
      { at: 30, kind: 'bat', count: 12 },
    ],
    waveLoop: 30,
    loot: { gold: 360, bricks: 36 },
  },
  {
    id: 12, world: 2, name: 'Shield Wall', tip: 'Shielded tower: break the shield before it recharges!',
    towerHp: 1000, shield: 300, par: 90, redSpeed: 1.2,
    recipe: {
      rowEvery: 2.1, scroll: 1.45, weights: { mul: 2, add: 2, sub: 1.8, div: 1, blade: 1.5, field: 1, empty: 0.3 }, mul: [2, 3], add: [20, 40], sub: [12, 24], div: [2, 4],
      breakers: { first: 5, every: 10, hp: [48, 80] },
    },
    lanes: [L, C, R], trickle: [{ kind: 'pip', every: 1.6, count: 1 }, { kind: 'knight', every: 7, count: 1 }],
    waves: [{ at: 8, kind: 'pip', count: 20 }, { at: 18, kind: 'brute', count: 1 }, { at: 24, kind: 'ninja', count: 12 }], waveLoop: 26,
    loot: { gold: 380, bricks: 38 },
  },
  {
    id: 13, world: 2, name: 'The Gauntlet', tip: 'Blades, splitters, shrink fields and brutes. Good luck.',
    towerHp: 1500, shield: 400, par: 95, redSpeed: 1.25,
    recipe: {
      rowEvery: 2, scroll: 1.55, weights: { mul: 2, add: 2, sub: 2, div: 1.2, blade: 1.5, wall: 1, field: 1, empty: 0.2 }, mul: [2, 3], add: [20, 40], sub: [14, 26], div: [2, 4],
      breakers: { first: 5, every: 10, hp: [50, 84] },
    },
    lanes: [L, R], trickle: [{ kind: 'pip', every: 1.4, count: 1 }, { kind: 'bat', every: 5, count: 2 }],
    waves: [
      { at: 8, kind: 'ninja', count: 12 },
      { at: 16, kind: 'brute', count: 1, lane: 0 },
      { at: 17, kind: 'brute', count: 1, lane: 1 },
      { at: 24, kind: 'pip', count: 24 },
      { at: 30, kind: 'bear', count: 3 },
    ],
    waveLoop: 32,
    loot: { gold: 420, bricks: 42 },
  },
  {
    id: 14, world: 2, name: 'Iron Citadel', tip: 'The fortress itself. Bring everything you have.',
    towerHp: 1300, shield: 250, par: 140, redSpeed: 1.25,
    recipe: {
      rowEvery: 2, scroll: 1.6, weights: { mul: 2, add: 2, sub: 2, div: 1.3, blade: 1.6, wall: 1, field: 1, empty: 0.2 }, mul: [2, 3], add: [22, 44], sub: [14, 28], div: [2, 4],
      breakers: { first: 4, every: 10, hp: [56, 96] },
    },
    lanes: [L, C, R], trickle: [{ kind: 'pip', every: 1.2, count: 1 }, { kind: 'knight', every: 6, count: 1 }, { kind: 'bat', every: 6, count: 2 }],
    waves: [
      { at: 8, kind: 'pip', count: 24 },
      { at: 16, kind: 'brute', count: 2 },
      { at: 22, kind: 'ninja', count: 16 },
      { at: 30, kind: 'bear', count: 4 },
      { at: 36, kind: 'brute', count: 3 },
    ],
    waveLoop: 38,
    loot: { gold: 600, bricks: 60 },
  },
];

/** Par time for a difficulty (tighter on Hard). */
export function parFor(level: LevelDef, diff: Difficulty): number {
  return Math.round(level.par * DIFFICULTY[diff].parMul);
}

/**
 * 2- and 3-star score targets for a difficulty. Two stars: a clean win that grabs most of
 * the loot. Three stars: no reds in the danger band, nearly all loot, and a finish well under par.
 */
export function starTargets(level: LevelDef, diff: Difficulty): readonly [number, number] {
  const d = DIFFICULTY[diff];
  const loot = level.loot.gold * d.lootMul + level.loot.bricks * d.lootMul * SCORE.perBrick;
  const two = SCORE.victory + 300 + 300 + 0.6 * loot;
  const three = SCORE.victory + SCORE.efficiencyMax + SCORE.safetyMax + 0.9 * loot + 0.3 * parFor(level, diff) * SCORE.speedPerSec;
  return [Math.round(two / 10) * 10, Math.round(three / 10) * 10];
}
