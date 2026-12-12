/*
 * The 15 levels as data. Sim coordinates: x in -4.5..4.5 across the lane, y from the
 * cannon line (0) to the tower (16.6). Gate w is full width; field w/h are full sizes.
 */

import { DIFFICULTY, type Difficulty, type MobId } from './config';
import type { GateType } from './gates';
import { SCORE } from './scoring';

export interface GateDef {
  type: GateType;
  value: number;
  x: number;
  y: number;
  w: number;
  /** Slides side to side: x + amp * sin(t * speed + phase). */
  move?: { amp: number; speed: number; phase?: number };
}

/** A rotating bar that pops blue units it touches (giants and champions are immune). */
export interface BladeDef {
  x: number;
  y: number;
  /** Half length. */
  len: number;
  /** Radians per second. */
  spin: number;
  phase?: number;
}

/** A splitter wall: a wedge that forks the stream left and right. */
export interface WallDef {
  x: number;
  y0: number;
  y1: number;
  w: number;
}

/** A shrink field: units crossing it become half-size, half-strength minis. */
export interface FieldDef {
  x: number;
  y: number;
  w: number;
  h: number;
}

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
  /** Spawn lane index into LevelDef.lanes; default random per unit. */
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
  gates: readonly GateDef[];
  blades?: readonly BladeDef[];
  walls?: readonly WallDef[];
  fields?: readonly FieldDef[];
  /** Spawn x positions in front of the tower. */
  lanes: readonly number[];
  redSpeed?: number;
  trickle: readonly TrickleDef[];
  waves: readonly WaveDef[];
  /** Waves repeat with this period (s); 0 = once. */
  waveLoop: number;
  loot: { gold: number; bricks: number };
}

export const WORLDS = [
  { name: 'Meadow', blurb: 'Learn to aim, multiply and crash.' },
  { name: 'Canyon', blurb: 'Moving gates, splitters and shrink fields.' },
  { name: 'Fortress', blurb: 'Blades, twin lanes and shielded towers.' },
] as const;

const P = Math.PI;

export const LEVELS: readonly LevelDef[] = [
  // ---- World 1: Meadow ----
  {
    id: 0, world: 0, name: 'First Volley', tip: 'Hold to fire, drag to aim. Shoot through the x2 gate!',
    towerHp: 240, par: 30,
    gates: [{ type: 'mul', value: 2, x: 0, y: 7, w: 3 }],
    lanes: [0], trickle: [{ kind: 'pip', every: 4, count: 1 }], waves: [], waveLoop: 0,
    loot: { gold: 100, bricks: 10 },
  },
  {
    id: 1, world: 0, name: 'Plus Ultra', tip: 'Blue + gates add bonus units until their pool runs dry.',
    towerHp: 500, par: 40,
    gates: [
      { type: 'mul', value: 2, x: -2.2, y: 6, w: 2.6 },
      { type: 'add', value: 15, x: 2.2, y: 6, w: 2.6 },
      { type: 'mul', value: 3, x: 0, y: 10.5, w: 2.2 },
    ],
    lanes: [0], trickle: [{ kind: 'pip', every: 3, count: 2 }], waves: [], waveLoop: 0,
    loot: { gold: 120, bricks: 12 },
  },
  {
    id: 2, world: 0, name: 'Seeing Red', tip: 'Red gates eat your units. Aim around them.',
    towerHp: 1100, par: 50,
    gates: [
      { type: 'mul', value: 2, x: -3, y: 5, w: 2.6 },
      { type: 'sub', value: 10, x: 0, y: 5, w: 2.6 },
      { type: 'mul', value: 2, x: 3, y: 5, w: 2.6 },
      { type: 'div', value: 2, x: -2, y: 10, w: 2.8 },
      { type: 'mul', value: 3, x: 2, y: 10, w: 2.8 },
    ],
    lanes: [0], trickle: [{ kind: 'pip', every: 2.5, count: 2 }],
    waves: [{ at: 12, kind: 'pip', count: 6 }, { at: 24, kind: 'pip', count: 6 }], waveLoop: 24,
    loot: { gold: 140, bricks: 14 },
  },
  {
    id: 3, world: 0, name: 'First Wave', tip: 'Waves are coming. Never let a red reach your cannon line!',
    towerHp: 1400, par: 50,
    gates: [
      { type: 'add', value: 20, x: -2.2, y: 5.5, w: 2.6 },
      { type: 'mul', value: 2, x: 2.2, y: 5.5, w: 2.6 },
      { type: 'sub', value: 6, x: -2, y: 9.5, w: 2.8 },
      { type: 'mul', value: 3, x: 2, y: 9.5, w: 2.8 },
      { type: 'mul', value: 2, x: 0, y: 12.6, w: 2.2 },
    ],
    lanes: [-1.5, 1.5], trickle: [{ kind: 'pip', every: 3, count: 1 }],
    waves: [
      { at: 8, kind: 'pip', count: 10 },
      { at: 18, kind: 'pip', count: 12 },
      { at: 28, kind: 'knight', count: 3 },
    ],
    waveLoop: 30,
    loot: { gold: 160, bricks: 16 },
  },
  {
    id: 4, world: 0, name: 'Granite Gus', tip: 'Fill the yellow meter, then release to launch Granite Gus!',
    towerHp: 1700, par: 60,
    gates: [
      { type: 'mul', value: 2, x: -2.5, y: 5, w: 2.8 },
      { type: 'mul', value: 2, x: 2.5, y: 5, w: 2.8 },
      { type: 'add', value: 25, x: 0, y: 8, w: 2.4 },
      { type: 'mul', value: 3, x: -2, y: 11.5, w: 2.8 },
      { type: 'div', value: 3, x: 2, y: 11.5, w: 2.8 },
    ],
    lanes: [-2, 0, 2], trickle: [{ kind: 'pip', every: 2.5, count: 1 }],
    waves: [
      { at: 6, kind: 'pip', count: 12 },
      { at: 15, kind: 'knight', count: 3 },
      { at: 16, kind: 'pip', count: 8 },
      { at: 25, kind: 'pip', count: 16 },
    ],
    waveLoop: 25,
    loot: { gold: 180, bricks: 18 },
  },
  // ---- World 2: Canyon ----
  {
    id: 5, world: 1, name: 'Shifting Sands', tip: 'These gates move. Time your stream!',
    towerHp: 1250, par: 60, redSpeed: 1.1,
    gates: [
      { type: 'mul', value: 3, x: 0, y: 6, w: 2.4, move: { amp: 2.8, speed: 0.9 } },
      { type: 'sub', value: 10, x: 0, y: 9.5, w: 2.6, move: { amp: 2.8, speed: 0.9, phase: P } },
      { type: 'mul', value: 2, x: 0, y: 12.6, w: 3.2 },
    ],
    lanes: [-2, 2], trickle: [{ kind: 'pip', every: 2.2, count: 1 }, { kind: 'ninja', every: 7, count: 2, start: 5 }],
    waves: [{ at: 10, kind: 'pip', count: 14 }, { at: 20, kind: 'ninja', count: 6 }], waveLoop: 20,
    loot: { gold: 220, bricks: 22 },
  },
  {
    id: 6, world: 1, name: 'Fork in the Road', tip: 'Splitter walls fork your stream. Pick a side!',
    towerHp: 2400, par: 60, redSpeed: 1.1,
    gates: [
      { type: 'mul', value: 3, x: -2.6, y: 8.5, w: 2.6 },
      { type: 'div', value: 2, x: 2.6, y: 8.5, w: 2.6 },
      { type: 'sub', value: 15, x: -2.6, y: 11.5, w: 2.6 },
      { type: 'add', value: 30, x: 2.6, y: 11.5, w: 2.6 },
      { type: 'mul', value: 2, x: 0, y: 13.4, w: 2.4, move: { amp: 2, speed: 1.1 } },
    ],
    walls: [{ x: 0, y0: 4.2, y1: 7, w: 0.6 }],
    lanes: [-2, 2], trickle: [{ kind: 'pip', every: 2.2, count: 1 }],
    waves: [{ at: 8, kind: 'pip', count: 14 }, { at: 18, kind: 'knight', count: 4 }, { at: 26, kind: 'ninja', count: 8 }], waveLoop: 26,
    loot: { gold: 240, bricks: 24 },
  },
  {
    id: 7, world: 1, name: 'Shrink Ray', tip: 'Shrink fields make half-size, half-strength minis. Bats fly over!',
    towerHp: 1400, par: 65, redSpeed: 1.15,
    gates: [
      { type: 'mul', value: 2, x: 0, y: 4.6, w: 3 },
      { type: 'mul', value: 4, x: -2.4, y: 10, w: 2.6 },
      { type: 'mul', value: 2, x: 2.4, y: 10, w: 2.6 },
      { type: 'sub', value: 12, x: 0, y: 12.8, w: 2.4 },
    ],
    fields: [{ x: -2.4, y: 7.4, w: 3, h: 1.4 }],
    lanes: [-2, 0, 2], trickle: [{ kind: 'pip', every: 2, count: 1 }, { kind: 'bat', every: 6, count: 2, start: 4 }],
    waves: [{ at: 9, kind: 'pip', count: 16 }, { at: 19, kind: 'bat', count: 8 }, { at: 27, kind: 'knight', count: 4 }], waveLoop: 27,
    loot: { gold: 260, bricks: 26 },
  },
  {
    id: 8, world: 1, name: 'Rush Hour', tip: 'Faster reds! Keep the stream flowing.',
    towerHp: 1650, par: 70, redSpeed: 1.35,
    gates: [
      { type: 'add', value: 30, x: -2.4, y: 5, w: 2.6 },
      { type: 'mul', value: 2, x: 2.4, y: 5, w: 2.6, move: { amp: 1.2, speed: 1.4 } },
      { type: 'mul', value: 3, x: 0, y: 9, w: 2.2, move: { amp: 2.6, speed: 0.8 } },
      { type: 'div', value: 2, x: -2.6, y: 12.6, w: 2.6 },
      { type: 'mul', value: 2, x: 2.6, y: 12.6, w: 2.6 },
    ],
    lanes: [-2.5, 0, 2.5], trickle: [{ kind: 'ninja', every: 2.5, count: 1 }, { kind: 'pip', every: 2, count: 1 }],
    waves: [{ at: 8, kind: 'ninja', count: 10 }, { at: 16, kind: 'pip', count: 18 }, { at: 24, kind: 'ninja', count: 12 }], waveLoop: 24,
    loot: { gold: 280, bricks: 28 },
  },
  {
    id: 9, world: 1, name: 'Canyon Keep', tip: 'Everything the canyon has. Use your champions!',
    towerHp: 1400, par: 80, redSpeed: 1.2,
    gates: [
      { type: 'mul', value: 2, x: -2.6, y: 7.6, w: 2.4 },
      { type: 'add', value: 40, x: 2.6, y: 7.6, w: 2.4 },
      { type: 'mul', value: 3, x: 0, y: 10.6, w: 2.2, move: { amp: 2.6, speed: 1 } },
      { type: 'sub', value: 20, x: -2.4, y: 13.2, w: 2.6 },
      { type: 'mul', value: 2, x: 2.4, y: 13.2, w: 2.6 },
    ],
    walls: [{ x: 0, y0: 4, y1: 6.4, w: 0.6 }],
    fields: [{ x: 2.6, y: 12, w: 2.6, h: 0.8 }],
    lanes: [-2.5, 0, 2.5], trickle: [{ kind: 'pip', every: 1.8, count: 1 }, { kind: 'bat', every: 6, count: 2 }],
    waves: [
      { at: 8, kind: 'pip', count: 16 },
      { at: 16, kind: 'knight', count: 5 },
      { at: 22, kind: 'bat', count: 10 },
      { at: 30, kind: 'bear', count: 2 },
    ],
    waveLoop: 30,
    loot: { gold: 320, bricks: 32 },
  },
  // ---- World 3: Fortress ----
  {
    id: 10, world: 2, name: 'Blade Runner', tip: 'Blade bars pop units. Giants and champions shrug them off.',
    towerHp: 900, par: 80, redSpeed: 1.2,
    gates: [
      { type: 'mul', value: 2, x: 0, y: 5, w: 3.4 },
      { type: 'mul', value: 3, x: -2.4, y: 11, w: 2.6 },
      { type: 'add', value: 40, x: 2.4, y: 11, w: 2.6 },
    ],
    blades: [
      { x: -2.2, y: 8, len: 1.5, spin: 2.2 },
      { x: 2.2, y: 8, len: 1.5, spin: -2.2, phase: P / 2 },
    ],
    lanes: [-2.5, 0, 2.5], trickle: [{ kind: 'pip', every: 1.8, count: 1 }, { kind: 'knight', every: 8, count: 1 }],
    waves: [{ at: 8, kind: 'pip', count: 18 }, { at: 18, kind: 'ninja', count: 10 }, { at: 28, kind: 'bear', count: 2 }], waveLoop: 28,
    loot: { gold: 340, bricks: 34 },
  },
  {
    id: 11, world: 2, name: 'Twin Gates', tip: 'Two spawn lanes. Watch both flanks!',
    towerHp: 1150, par: 90, redSpeed: 1.2,
    gates: [
      { type: 'mul', value: 3, x: 0, y: 6, w: 2.4 },
      { type: 'sub', value: 15, x: -3, y: 6, w: 2.2 },
      { type: 'sub', value: 15, x: 3, y: 6, w: 2.2 },
      { type: 'mul', value: 2, x: -2.4, y: 10.5, w: 2.6 },
      { type: 'mul', value: 2, x: 2.4, y: 10.5, w: 2.6 },
    ],
    blades: [{ x: 0, y: 13, len: 1.4, spin: 1.8 }],
    lanes: [-3, 3], trickle: [{ kind: 'pip', every: 1.6, count: 1 }, { kind: 'ninja', every: 5, count: 2 }],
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
    towerHp: 1000, shield: 350, par: 80, redSpeed: 1.2,
    gates: [
      { type: 'mul', value: 2, x: -2.4, y: 5, w: 2.6 },
      { type: 'add', value: 50, x: 2.4, y: 5, w: 2.6 },
      { type: 'mul', value: 3, x: 0, y: 9, w: 2.4, move: { amp: 2.4, speed: 0.9 } },
      { type: 'div', value: 2, x: -2.6, y: 12.6, w: 2.4 },
      { type: 'mul', value: 2, x: 2.6, y: 12.6, w: 2.4 },
    ],
    blades: [{ x: -3, y: 11, len: 1.1, spin: 2.6 }],
    fields: [{ x: 2.6, y: 11, w: 2.4, h: 0.8 }],
    lanes: [-2.5, 0, 2.5], trickle: [{ kind: 'pip', every: 1.6, count: 1 }, { kind: 'knight', every: 7, count: 1 }],
    waves: [{ at: 8, kind: 'pip', count: 20 }, { at: 18, kind: 'brute', count: 1 }, { at: 24, kind: 'ninja', count: 12 }], waveLoop: 26,
    loot: { gold: 380, bricks: 38 },
  },
  {
    id: 13, world: 2, name: 'The Gauntlet', tip: 'Blades, splitters, shrink fields and brutes. Good luck.',
    towerHp: 1200, shield: 300, par: 90, redSpeed: 1.25,
    gates: [
      { type: 'mul', value: 3, x: -2.6, y: 7.8, w: 2.4 },
      { type: 'mul', value: 2, x: 2.6, y: 7.8, w: 2.4 },
      { type: 'sub', value: 25, x: 0, y: 10.4, w: 2.4, move: { amp: 2.8, speed: 1.1 } },
      { type: 'mul', value: 2, x: -2.4, y: 13.2, w: 2.6 },
      { type: 'add', value: 40, x: 2.4, y: 13.2, w: 2.6 },
    ],
    walls: [{ x: 0, y0: 4, y1: 6.4, w: 0.6 }],
    blades: [{ x: -2.6, y: 11.6, len: 1.1, spin: 2.4 }, { x: 2.6, y: 11.6, len: 1.1, spin: -2.4 }],
    fields: [{ x: 2.6, y: 6.6, w: 2.4, h: 0.7 }],
    lanes: [-3, 3], trickle: [{ kind: 'pip', every: 1.4, count: 1 }, { kind: 'bat', every: 5, count: 2 }],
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
    towerHp: 1500, shield: 450, par: 140, redSpeed: 1.25,
    gates: [
      { type: 'mul', value: 2, x: -3, y: 5, w: 2.4 },
      { type: 'add', value: 60, x: 0, y: 5, w: 2.4 },
      { type: 'mul', value: 2, x: 3, y: 5, w: 2.4 },
      { type: 'mul', value: 3, x: 0, y: 9.2, w: 2.2, move: { amp: 2.8, speed: 1 } },
      { type: 'sub', value: 30, x: -2.6, y: 12.8, w: 2.4 },
      { type: 'mul', value: 2, x: 2.6, y: 12.8, w: 2.4, move: { amp: 0.8, speed: 1.6 } },
    ],
    blades: [{ x: -2.8, y: 7.2, len: 1.2, spin: 2.4 }, { x: 2.8, y: 7.2, len: 1.2, spin: -2.4 }, { x: 0, y: 11.2, len: 1.3, spin: 2 }],
    fields: [{ x: -2.6, y: 11, w: 2.4, h: 0.7 }],
    lanes: [-3, 0, 3], trickle: [{ kind: 'pip', every: 1.2, count: 1 }, { kind: 'knight', every: 6, count: 1 }, { kind: 'bat', every: 6, count: 2 }],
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
