/*
 * Game rules as data: arena size, mobs, launchers, champions and difficulty.
 * Sim coordinates: x runs across the lane (-HALF_W..HALF_W), y runs from the
 * cannon line (0) up to the enemy tower (TOWER_Y). One unit is about one mob width x 2.
 */

export const TICK_RATE = 30;
export const DT = 1 / TICK_RATE;

export const HALF_W = 4.5;
export const LANE_LEN = 18;
export const TOWER_Y = 16.6;
/** Blue units within this distance in front of the tower hit it. */
export const TOWER_REACH = 0.9;
export const DANGER_Y = 2.6;
export const CANNON_Y = 0.35;
export const CANNON_SPEED = 14;
/** Seconds before the tower starts sending waves. */
export const SPAWN_DELAY = 2.5;
/** Beyond this many live entities per side, gates grow stack counts instead of spawning. */
export const SOFT_CAP = 1600;
export const MAX_UNITS = 4096;
export const LOOT_TIME = 5;

/** Blue units walk this fast at speed 1.0 (world units per second); reds are slower. */
export const BLUE_BASE_SPEED = 3.1;
export const RED_BASE_SPEED = 1.15;

export type MobId = 'pip' | 'ninja' | 'bat' | 'knight' | 'bear' | 'brute';
export type PlayerMobId = Exclude<MobId, 'brute'>;
export type ChampionId = 'gus' | 'zaplynx' | 'frostmane' | 'echo';
export type LauncherId = 'popgun' | 'rattler' | 'trident' | 'bertha' | 'dragon';
export type Difficulty = 'easy' | 'normal' | 'hard';

export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];

/** Unit kinds share one numbering for rendering (one instanced mesh per kind). */
export const KIND = {
  pip: 0,
  ninja: 1,
  bat: 2,
  knight: 3,
  bear: 4,
  brute: 5,
  gus: 6,
  zaplynx: 7,
  frostmane: 8,
  echo: 9,
} as const;
export const KIND_COUNT = 10;
export type KindId = MobId | ChampionId;

export interface MobDef {
  id: MobId;
  name: string;
  legendName: string;
  speed: number;
  hp: number;
  atk: number;
  radius: number;
  /** Flies over shrink fields and splitter walls (not blade bars). */
  flying?: boolean;
  /** Walks through the first minus gate it touches. */
  ignoresMinus?: boolean;
  /** Knocks back nearby reds when it kills one. */
  knockback?: boolean;
  /** Only the enemy fields it. */
  enemyOnly?: boolean;
  blurb: string;
}

export const MOBS: Record<MobId, MobDef> = {
  pip: { id: 'pip', name: 'Pip', legendName: 'Prism Pip', speed: 1.0, hp: 1, atk: 1, radius: 0.16, blurb: 'Plucky all-rounder.' },
  ninja: { id: 'ninja', name: 'Shadow Ninja', legendName: 'Void Ninja', speed: 1.8, hp: 1, atk: 1, radius: 0.15, blurb: 'Fast. Reaches the tower before reds can react.' },
  bat: { id: 'bat', name: 'Dusk Bat', legendName: 'Eclipse Bat', speed: 2.0, hp: 1, atk: 1, radius: 0.15, flying: true, blurb: 'Flies over shrink fields and splitter walls.' },
  knight: { id: 'knight', name: 'Iron Knight', legendName: 'Golden Knight', speed: 0.7, hp: 3, atk: 3, radius: 0.2, ignoresMinus: true, blurb: 'Tough. Shrugs off the first minus gate it meets.' },
  bear: { id: 'bear', name: 'Bramble Bear', legendName: 'Thorn King', speed: 0.55, hp: 5, atk: 4, radius: 0.27, knockback: true, blurb: 'Slow brawler. Knocks reds back when it flattens one.' },
  brute: { id: 'brute', name: 'Brute', legendName: 'Brute', speed: 0.45, hp: 8, atk: 8, radius: 0.34, enemyOnly: true, blurb: 'Enemy heavy.' },
};

export const PLAYER_MOBS: readonly PlayerMobId[] = ['pip', 'ninja', 'bat', 'knight', 'bear'];

export interface LauncherDef {
  id: LauncherId;
  name: string;
  /** Shots per second before Forge bonuses. */
  rate: number;
  /** Units per shot (fan). */
  fan: number;
  /** Fan spread: lateral speed of the outer units. */
  fanSpeed: number;
  /** Random lateral jitter at the muzzle. */
  jitter: number;
  /** Champion meter needs this many times more shots. */
  meterMul: number;
  /** Forge level that unlocks it. */
  forge: number;
  giant?: boolean;
  flame?: boolean;
  blurb: string;
}

export const LAUNCHERS: Record<LauncherId, LauncherDef> = {
  popgun: { id: 'popgun', name: 'Popgun', rate: 8, fan: 1, fanSpeed: 0, jitter: 0.04, meterMul: 1, forge: 0, blurb: 'Steady, tight stream.' },
  rattler: { id: 'rattler', name: 'Rattler', rate: 15, fan: 1, fanSpeed: 0, jitter: 0.32, meterMul: 1.2, forge: 1, blurb: 'Fast, sprayed stream. Champion charges 20% slower.' },
  trident: { id: 'trident', name: 'Trident', rate: 4, fan: 3, fanSpeed: 0.9, jitter: 0.04, meterMul: 1, forge: 2, blurb: 'Three-way fan volleys.' },
  bertha: { id: 'bertha', name: 'Big Bertha', rate: 1.2, fan: 1, fanSpeed: 0, jitter: 0, meterMul: 1, forge: 3, giant: true, blurb: 'Slow giants: 10 HP, 10 attack, immune to blades. Gates multiply giants.' },
  dragon: { id: 'dragon', name: "Dragon's Breath", rate: 5, fan: 1, fanSpeed: 0, jitter: 0.1, meterMul: 1, forge: 4, flame: true, blurb: 'Flame cone burns reds near the cannon line.' },
};

export const LAUNCHER_ORDER: readonly LauncherId[] = ['popgun', 'rattler', 'trident', 'bertha', 'dragon'];

export const GIANT = { hp: 10, atk: 10, scale: 2.1, speedMul: 0.75 } as const;
export const FLAME = { range: 3.2, halfAngle: 0.5, dps: 3 } as const;

export interface ChampionDef {
  id: ChampionId;
  name: string;
  legendName: string;
  hp: number;
  /** Damage dealt to the tower on arrival. */
  atk: number;
  speed: number;
  radius: number;
  ability: string;
  ult: string;
  ultBlurb: string;
  /** Highest level index (0-based) that must be reached to field this champion. */
  unlockLevel: number;
}

export const CHAMPIONS: Record<ChampionId, ChampionDef> = {
  gus: {
    id: 'gus', name: 'Granite Gus', legendName: 'Obsidian Gus', hp: 60, atk: 30, speed: 0.9, radius: 0.55, unlockLevel: 4,
    ability: 'Rolls up the lane flattening reds.', ult: 'Landslide', ultBlurb: 'A rockfall sweeps the lane: every red is crushed.',
  },
  zaplynx: {
    id: 'zaplynx', name: 'Zaplynx', legendName: 'Thunder Zaplynx', hp: 25, atk: 20, speed: 2.1, radius: 0.36, unlockLevel: 5,
    ability: 'Fastest. Chain lightning hits 4 reds a second.', ult: 'Storm Front', ultBlurb: 'Lightning strikes every red and stuns the spawner for 3 s.',
  },
  frostmane: {
    id: 'frostmane', name: 'Frostmane', legendName: 'Glacier Frostmane', hp: 40, atk: 20, speed: 1.0, radius: 0.45, unlockLevel: 7,
    ability: 'Freezing aura slows reds 60%; frozen reds shatter in one hit.', ult: 'Whiteout', ultBlurb: 'Freezes every red for 4 s, then shatters half of them.',
  },
  echo: {
    id: 'echo', name: 'Echo Prime', legendName: 'Echo Omega', hp: 30, atk: 20, speed: 1.2, radius: 0.38, unlockLevel: 10,
    ability: 'Gates apply to her (she splits into copies). Sheds 3 units a second.', ult: 'Mirror Legion', ultBlurb: 'Doubles every blue unit on the field.',
  },
};

export const CHAMPION_ORDER: readonly ChampionId[] = ['gus', 'zaplynx', 'frostmane', 'echo'];

export const CHAMP = {
  /** Shots to fill the champion meter. */
  meterShots: 60,
  /** Champion damage to fill the ultimate meter. */
  ultDamage: 40,
  zapEvery: 1,
  zapChain: 4,
  zapDamage: 2,
  zapRange: 3.6,
  zapHop: 2.6,
  auraRadius: 2.4,
  auraSlow: 0.6,
  shedPerSec: 3,
  echoMaxCopies: 6,
  stormDamage: 3,
  stormStun: 3,
  whiteoutTime: 4,
} as const;

/** Card tiers: 0 Common .. 3 Legendary. Multiplies HP and attack. */
export const TIER_NAMES = ['Common', 'Rare', 'Epic', 'Legendary'] as const;
export const TIER_MUL = [1, 1.25, 1.5, 1.9] as const;

export interface DifficultyDef {
  hpMul: number;
  rateMul: number;
  /** Par scales less than the tower HP on Hard (and more on Easy), so Hard's par is tighter. */
  parMul: number;
  lootMul: number;
  /** Lane spawner: odds of bad lanes, bad/good gate values, row rate, scroll speed, breaker HP. */
  badMul: number;
  badValMul: number;
  goodValMul: number;
  rowMul: number;
  scrollMul: number;
  breakerHpMul: number;
}

export const DIFFICULTY: Record<Difficulty, DifficultyDef> = {
  easy: { hpMul: 0.75, rateMul: 0.8, parMul: 0.9, lootMul: 1, badMul: 0.7, badValMul: 0.8, goodValMul: 1.15, rowMul: 0.9, scrollMul: 0.9, breakerHpMul: 0.75 },
  normal: { hpMul: 1, rateMul: 1, parMul: 1, lootMul: 1, badMul: 1, badValMul: 1, goodValMul: 1, rowMul: 1, scrollMul: 1, breakerHpMul: 1 },
  hard: { hpMul: 1.4, rateMul: 1.3, parMul: 1.2, lootMul: 2, badMul: 1.5, badValMul: 1.4, goodValMul: 0.85, rowMul: 1.15, scrollMul: 1.15, breakerHpMul: 1.25 },
};

/** Kind index for a mob or champion id. */
export function kindOf(id: KindId): number {
  return KIND[id];
}
