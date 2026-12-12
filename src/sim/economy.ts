/*
 * Meta progression: gold and blue bricks, buildings, cards, unlocks and level records.
 * Pure functions over a plain, JSON-safe save object; the client stores it in localStorage.
 */

import type { BattleMods, Loadout } from './battle';
import {
  CHAMPION_ORDER, CHAMPIONS, type ChampionId, DIFFICULTIES, type Difficulty, LAUNCHER_ORDER, LAUNCHERS, type LauncherId,
  PLAYER_MOBS, type PlayerMobId, TIER_MUL,
} from './config';
import { LEVELS } from './levels';
import { type ScoreBreakdown } from './scoring';

export type BuildingId = 'hall' | 'forge' | 'barracks' | 'shrine' | 'mint';
export const BUILDING_ORDER: readonly BuildingId[] = ['hall', 'forge', 'barracks', 'shrine', 'mint'];

export interface Cost {
  gold: number;
  bricks: number;
}

export interface BuildingDef {
  id: BuildingId;
  name: string;
  start: number;
  max: number;
  /** costs[k] = cost to reach level start + 1 + k. */
  costs: readonly Cost[];
  blurb: string;
}

const c = (bricks: number, gold: number): Cost => ({ gold, bricks });

export const BUILDINGS: Record<BuildingId, BuildingDef> = {
  hall: { id: 'hall', name: 'Command Hall', start: 1, max: 5, costs: [c(40, 300), c(90, 700), c(160, 1400), c(260, 2500)], blurb: 'Caps every other building. Lv3 unlocks champion ultimates.' },
  forge: { id: 'forge', name: 'Forge', start: 0, max: 4, costs: [c(20, 150), c(50, 450), c(100, 1000), c(180, 1900)], blurb: 'Each level unlocks a launcher and adds +5% fire rate.' },
  barracks: { id: 'barracks', name: 'Barracks', start: 1, max: 4, costs: [c(35, 250), c(80, 650), c(150, 1500)], blurb: 'Unlocks card tiers: Rare at Lv2, Epic at Lv3, Legendary at Lv4.' },
  shrine: { id: 'shrine', name: 'Hero Shrine', start: 0, max: 5, costs: [c(25, 200), c(50, 450), c(90, 800), c(140, 1300), c(200, 2000)], blurb: '+15% champion HP and damage per level, and a faster champion meter.' },
  mint: { id: 'mint', name: 'Coin Mint', start: 0, max: 3, costs: [c(30, 250), c(70, 600), c(130, 1200)], blurb: '+10% gold from loot per level.' },
};

export type CardId = PlayerMobId | ChampionId;
export const CARD_ORDER: readonly CardId[] = [...PLAYER_MOBS, ...CHAMPION_ORDER];

/** Gold cost to buy tier 1..3 (index 0 unused: Common is unlocked by progress). */
export const CARD_COST = [0, 250, 600, 1500] as const;
export const CHAMP_CARD_MUL = 1.4;

/** Mobs unlock (at Common) when this many levels are cleared. */
export const MOB_UNLOCK: Record<PlayerMobId, number> = { pip: 0, ninja: 2, knight: 3, bat: 6, bear: 8 };

export interface LevelRecord {
  best: number;
  stars: number;
}

export interface SaveData {
  version: 1;
  gold: number;
  bricks: number;
  buildings: Record<BuildingId, number>;
  /** Purchased card tier per mob/champion (0 = Common). */
  cards: Record<CardId, number>;
  /** Keyed `${levelId}:${difficulty}`. */
  records: Record<string, LevelRecord>;
  loadout: Loadout;
  difficulty: Difficulty;
  muted: boolean;
  lowFx: boolean;
}

export function newSave(): SaveData {
  return {
    version: 1,
    gold: 0,
    bricks: 0,
    buildings: { hall: 1, forge: 0, barracks: 1, shrine: 0, mint: 0 },
    cards: { pip: 0, ninja: 0, bat: 0, knight: 0, bear: 0, gus: 0, zaplynx: 0, frostmane: 0, echo: 0 },
    records: {},
    loadout: { launcher: 'popgun', mob: 'pip', champion: null },
    difficulty: 'normal',
    muted: false,
    lowFx: false,
  };
}

function num(v: unknown, d: number, lo = 0, hi = Number.MAX_SAFE_INTEGER): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function rec(v: unknown): Record<string, unknown> {
  return isRecord(v) ? v : {};
}

/** Narrows an unknown value to one of a list of string literals. */
export function oneOf<T extends string>(list: readonly T[], v: unknown): v is T {
  return list.some((x) => x === v);
}

/** Rebuilds a save from untrusted JSON, falling back to defaults field by field. */
export function sanitizeSave(raw: unknown): SaveData {
  const s = newSave();
  const r = rec(raw);
  s.gold = Math.floor(num(r.gold, 0));
  s.bricks = Math.floor(num(r.bricks, 0));
  const b = rec(r.buildings);
  for (const id of BUILDING_ORDER) s.buildings[id] = Math.floor(num(b[id], BUILDINGS[id].start, BUILDINGS[id].start, BUILDINGS[id].max));
  const cards = rec(r.cards);
  for (const id of CARD_ORDER) s.cards[id] = Math.floor(num(cards[id], 0, 0, 3));
  const records = rec(r.records);
  for (const [k, v] of Object.entries(records)) {
    const lr = rec(v);
    if (!/^\d+:(easy|normal|hard)$/.test(k)) continue;
    s.records[k] = { best: Math.floor(num(lr.best, 0)), stars: Math.floor(num(lr.stars, 0, 0, 3)) };
  }
  const lo = rec(r.loadout);
  if (oneOf(LAUNCHER_ORDER, lo.launcher)) s.loadout.launcher = lo.launcher;
  if (oneOf(PLAYER_MOBS, lo.mob)) s.loadout.mob = lo.mob;
  if (oneOf(CHAMPION_ORDER, lo.champion)) s.loadout.champion = lo.champion;
  if (oneOf(DIFFICULTIES, r.difficulty)) s.difficulty = r.difficulty;
  s.muted = r.muted === true;
  s.lowFx = r.lowFx === true;
  return s;
}

// ---- Buildings ----

export function buildingCost(id: BuildingId, level: number): Cost | null {
  const b = BUILDINGS[id];
  if (level >= b.max) return null;
  return b.costs[level - b.start] ?? null;
}

export type Refusal = 'max' | 'hall' | 'gold' | 'bricks' | 'barracks' | 'locked' | null;

export function upgradeRefusal(s: SaveData, id: BuildingId): Refusal {
  const lvl = s.buildings[id];
  const cost = buildingCost(id, lvl);
  if (!cost) return 'max';
  if (id !== 'hall' && lvl + 1 > s.buildings.hall) return 'hall';
  if (s.gold < cost.gold) return 'gold';
  if (s.bricks < cost.bricks) return 'bricks';
  return null;
}

/** Returns a new save with the building upgraded, or the same save if refused. */
export function upgradeBuilding(s: SaveData, id: BuildingId): SaveData {
  if (upgradeRefusal(s, id) !== null) return s;
  const cost = buildingCost(id, s.buildings[id]);
  if (!cost) return s;
  return { ...s, gold: s.gold - cost.gold, bricks: s.bricks - cost.bricks, buildings: { ...s.buildings, [id]: s.buildings[id] + 1 } };
}

// ---- Cards ----

export function isChampionCard(id: CardId): id is ChampionId {
  return oneOf(CHAMPION_ORDER, id);
}

export function cardCost(id: CardId, tier: number): number {
  const base = CARD_COST[tier] ?? 0;
  return Math.round(isChampionCard(id) ? base * CHAMP_CARD_MUL : base);
}

export function cardRefusal(s: SaveData, id: CardId): Refusal {
  const tier = s.cards[id];
  if (tier >= 3) return 'max';
  if (!cardUnlocked(s, id)) return 'locked';
  const next = tier + 1;
  if (s.buildings.barracks < next + 1) return 'barracks';
  if (s.gold < cardCost(id, next)) return 'gold';
  return null;
}

export function buyCard(s: SaveData, id: CardId): SaveData {
  if (cardRefusal(s, id) !== null) return s;
  const next = s.cards[id] + 1;
  return { ...s, gold: s.gold - cardCost(id, next), cards: { ...s.cards, [id]: next } };
}

// ---- Progress and unlocks ----

export function recordKey(level: number, diff: Difficulty): string {
  return level + ':' + diff;
}

export function starsFor(s: SaveData, level: number, diff: Difficulty): number {
  return s.records[recordKey(level, diff)]?.stars ?? 0;
}

/** Best stars on any difficulty. */
export function bestStars(s: SaveData, level: number): number {
  return Math.max(...DIFFICULTIES.map((d) => starsFor(s, level, d)));
}

export function levelCleared(s: SaveData, level: number): boolean {
  return bestStars(s, level) > 0;
}

export function clearedCount(s: SaveData): number {
  return LEVELS.filter((l) => levelCleared(s, l.id)).length;
}

/** Level 0 is open; each later level opens once the previous one is won on any difficulty. */
export function levelUnlocked(s: SaveData, level: number): boolean {
  return level === 0 || levelCleared(s, level - 1);
}

/** Hard opens after a 1-star win on Normal. */
export function difficultyUnlocked(s: SaveData, level: number, diff: Difficulty): boolean {
  if (!levelUnlocked(s, level)) return false;
  if (diff !== 'hard') return true;
  return starsFor(s, level, 'normal') > 0;
}

/** Highest unlocked level index. */
export function reachedLevel(s: SaveData): number {
  let r = 0;
  for (const l of LEVELS) if (levelUnlocked(s, l.id)) r = l.id;
  return r;
}

export function launcherUnlocked(s: SaveData, id: LauncherId): boolean {
  return s.buildings.forge >= LAUNCHERS[id].forge;
}

export function mobUnlocked(s: SaveData, id: PlayerMobId): boolean {
  return clearedCount(s) >= MOB_UNLOCK[id];
}

/** A champion unlocks once the level that introduces it is reached; then it can go anywhere. */
export function championUnlocked(s: SaveData, id: ChampionId): boolean {
  return reachedLevel(s) >= CHAMPIONS[id].unlockLevel;
}

export function cardUnlocked(s: SaveData, id: CardId): boolean {
  return isChampionCard(id) ? championUnlocked(s, id) : mobUnlocked(s, id);
}

/** Replaces anything locked in the loadout with the first unlocked option. */
export function validLoadout(s: SaveData): Loadout {
  const l = s.loadout;
  const launcher = launcherUnlocked(s, l.launcher) ? l.launcher : 'popgun';
  const mob = mobUnlocked(s, l.mob) ? l.mob : 'pip';
  let champion = l.champion && championUnlocked(s, l.champion) ? l.champion : null;
  if (!champion) champion = CHAMPION_ORDER.find((ch) => championUnlocked(s, ch)) ?? null;
  return { launcher, mob, champion };
}

/** Battle bonuses from buildings and cards. */
export function battleMods(s: SaveData, loadout: Loadout): BattleMods {
  const shrine = s.buildings.shrine;
  const champTier = loadout.champion ? s.cards[loadout.champion] : 0;
  return {
    fireRateMul: 1 + 0.05 * s.buildings.forge,
    champMul: (1 + 0.15 * shrine) * (TIER_MUL[champTier] ?? 1),
    meterMul: 1 - 0.07 * shrine,
    ultUnlocked: s.buildings.hall >= 3,
    mobTier: s.cards[loadout.mob],
    champTier,
    goldMul: 1 + 0.1 * s.buildings.mint,
  };
}

export interface BattleOutcome {
  won: boolean;
  score: ScoreBreakdown;
  stars: number;
  gold: number;
  bricks: number;
}

export interface Applied {
  save: SaveData;
  newBest: boolean;
  /** Levels that just became playable. */
  unlockedLevel: number | null;
}

/** Banks loot (also on defeat: nothing collected, nothing lost) and updates the level record. */
export function applyOutcome(s: SaveData, level: number, diff: Difficulty, o: BattleOutcome): Applied {
  const key = recordKey(level, diff);
  const prev = s.records[key] ?? { best: 0, stars: 0 };
  const wasUnlocked = levelUnlocked(s, level + 1);
  const records = { ...s.records };
  const newBest = o.won && o.score.total > prev.best;
  if (o.won) records[key] = { best: Math.max(prev.best, o.score.total), stars: Math.max(prev.stars, o.stars) };
  const save: SaveData = { ...s, gold: s.gold + Math.max(0, Math.round(o.gold)), bricks: s.bricks + Math.max(0, Math.round(o.bricks)), records };
  const nowUnlocked = level + 1 < LEVELS.length && !wasUnlocked && levelUnlocked(save, level + 1);
  return { save, newBest, unlockedLevel: nowUnlocked ? level + 1 : null };
}

export function totalStars(s: SaveData): number {
  let t = 0;
  for (const l of LEVELS) for (const d of DIFFICULTIES) t += starsFor(s, l.id, d);
  return t;
}
