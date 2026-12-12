/*
 * The three-lane spawner: pure functions that turn a level's recipe into rows of
 * lane contents (gates and obstacles) and breaker blocks.
 *
 * Fairness rules (checked by tests):
 * - every row offers at least one lane that does no harm (a good gate, empty, or a splitter wall);
 * - a lane never gets multiply gates in two rows running (keeps the crowd from exploding);
 * - at most two lanes hold a breaker block at once (a breaker lane spawns nothing until it is
 *   smashed, so the remaining lane always carries the row's normal content);
 * - a breaker's HP is capped relative to the crowd a player can be expected to have.
 *
 * Layout randomness comes from its own RNG seeded only by level and difficulty, so the
 * same level on the same difficulty always deals the same rows (star scores are comparable).
 */

import { DIFFICULTIES, type Difficulty, type DifficultyDef, HALF_W } from './config';
import type { GateType } from './gates';
import { Rng } from './rng';

export const LANE_COUNT = 3;
export const LANE_W = (HALF_W * 2) / LANE_COUNT;
/** Rows appear here (sim y) and scroll down to DESPAWN_Y. */
export const SPAWN_Y = 13.8;
export const DESPAWN_Y = 1.7;
export const GATE_W = LANE_W - 0.45;
export const BREAKER_W = LANE_W - 0.5;
export const BREAKER_H = 0.9;
/** Breakers sit at one of these heights in their lane. */
export const BREAKER_Y: readonly number[] = [6.2, 7.6, 9.0];
export const BLADE_LEN = 1.05;
export const WALL_LEN = 1.5;
export const FIELD_H = 1.1;

export function laneX(lane: number): number {
  return -HALF_W + LANE_W * (lane + 0.5);
}

export function laneOf(x: number): number {
  return Math.max(0, Math.min(LANE_COUNT - 1, Math.floor((x + HALF_W) / LANE_W)));
}

export type ObstacleType = 'blade' | 'wall' | 'field';
export type ContentKind = GateType | ObstacleType | 'empty';

export type LaneContent =
  | { k: 'gate'; type: GateType; value: number }
  | { k: 'blade'; spin: number }
  | { k: 'wall' }
  | { k: 'field' }
  | { k: 'empty' };

export interface BreakerRecipe {
  /** First breaker (s after the start). */
  first: number;
  every: number;
  hp: readonly [number, number];
}

export interface Recipe {
  /** Seconds between rows on Normal. */
  rowEvery: number;
  /** Scroll speed (world units per second) on Normal. */
  scroll: number;
  /** Relative odds of each lane content. */
  weights: Partial<Record<ContentKind, number>>;
  mul: readonly [number, number];
  add: readonly [number, number];
  sub: readonly [number, number];
  div: readonly [number, number];
  breakers?: BreakerRecipe;
}

const BAD: ReadonlySet<ContentKind> = new Set<ContentKind>(['sub', 'div', 'blade', 'field']);

export function isHarmful(c: LaneContent): boolean {
  switch (c.k) {
    case 'gate':
      return c.type === 'sub' || c.type === 'div';
    case 'blade':
    case 'field':
      return true;
    case 'wall':
    case 'empty':
      return false;
  }
}

/** Effective weights after difficulty: Hard has more bad lanes, Easy fewer. */
export function weightsFor(r: Recipe, d: DifficultyDef): [ContentKind, number][] {
  const out: [ContentKind, number][] = [];
  for (const [k, w] of Object.entries(r.weights)) {
    if (!isKind(k) || !w || w <= 0) continue;
    out.push([k, BAD.has(k) ? w * d.badMul : w]);
  }
  return out;
}

function isKind(k: string): k is ContentKind {
  return ['mul', 'add', 'sub', 'div', 'blade', 'wall', 'field', 'empty'].includes(k);
}

function pick(rng: Rng, ws: readonly [ContentKind, number][]): ContentKind {
  let total = 0;
  for (const [, w] of ws) total += w;
  let r = rng.next() * total;
  for (const [k, w] of ws) {
    r -= w;
    if (r <= 0) return k;
  }
  return ws[ws.length - 1]?.[0] ?? 'empty';
}

function intIn(rng: Rng, [a, b]: readonly [number, number]): number {
  return Math.floor(a + rng.next() * (b - a + 1));
}

function make(rng: Rng, k: ContentKind, r: Recipe, d: DifficultyDef): LaneContent {
  switch (k) {
    case 'mul':
      return { k: 'gate', type: 'mul', value: Math.max(2, intIn(rng, r.mul)) };
    case 'add':
      return { k: 'gate', type: 'add', value: Math.max(1, Math.round(intIn(rng, r.add) * d.goodValMul)) };
    case 'sub':
      return { k: 'gate', type: 'sub', value: Math.max(1, Math.round(intIn(rng, r.sub) * d.badValMul)) };
    case 'div':
      return { k: 'gate', type: 'div', value: Math.max(2, Math.min(6, Math.round(intIn(rng, r.div) * Math.sqrt(d.badValMul)))) };
    case 'blade':
      return { k: 'blade', spin: (rng.next() < 0.5 ? -1 : 1) * (1.8 + rng.next() * 1.2) };
    case 'wall':
      return { k: 'wall' };
    case 'field':
      return { k: 'field' };
    case 'empty':
      return { k: 'empty' };
  }
}

/** A good gate for the fairness fix-up: whichever good gate the recipe allows. */
function goodGate(rng: Rng, r: Recipe, d: DifficultyDef): LaneContent {
  const hasMul = (r.weights.mul ?? 0) > 0;
  const hasAdd = (r.weights.add ?? 0) > 0;
  if (hasMul && (!hasAdd || rng.next() < 0.6)) return make(rng, 'mul', r, d);
  if (hasAdd) return make(rng, 'add', r, d);
  return { k: 'empty' };
}

export function isMul(c: LaneContent | undefined): boolean {
  return c !== undefined && c.k === 'gate' && c.type === 'mul';
}

/** One row of three lanes, fair by construction. `prev` is the row before it (nearer the player). */
export function generateRow(rng: Rng, r: Recipe, d: DifficultyDef, prev: readonly LaneContent[] | null = null): LaneContent[] {
  const ws = weightsFor(r, d);
  const noMul = ws.filter(([k]) => k !== 'mul');
  const row: LaneContent[] = [];
  for (let i = 0; i < LANE_COUNT; i++) {
    const choices = isMul(prev?.[i]) && noMul.length > 0 ? noMul : ws;
    row.push(make(rng, pick(rng, choices), r, d));
  }
  // Never a row without a safe lane.
  if (row.every(isHarmful)) fixLane(rng, row, r, d, prev);
  // Never an all-empty row either: give the player something to aim for.
  if (row.every((c): boolean => c.k === 'empty')) fixLane(rng, row, r, d, prev);
  return row;
}

/** Replaces one lane with a good gate (an add gate if a multiply would break the no-repeat rule). */
function fixLane(rng: Rng, row: LaneContent[], r: Recipe, d: DifficultyDef, prev: readonly LaneContent[] | null): void {
  const lane = rng.int(LANE_COUNT);
  let g = goodGate(rng, r, d);
  if (isMul(g) && isMul(prev?.[lane])) g = (r.weights.add ?? 0) > 0 ? make(rng, 'add', r, d) : { k: 'empty' };
  row[lane] = g;
}

/** Breaker HP cap: about a couple of seconds of a typical stream, growing per world. */
export function breakerCap(world: number): number {
  return Math.round(40 * (1 + world * 0.6));
}

export function breakerHp(rng: Rng, b: BreakerRecipe, d: DifficultyDef, world: number): number {
  return Math.max(3, Math.min(breakerCap(world), Math.round(intIn(rng, b.hp) * d.breakerHpMul)));
}

/** Seed for a level's layout: depends only on level and difficulty. */
export function layoutSeed(levelId: number, diff: Difficulty): number {
  return (0x5bd1e995 ^ Math.imul(levelId + 1, 0x27d4eb2d) ^ Math.imul(DIFFICULTIES.indexOf(diff) + 7, 0x165667b1)) >>> 0;
}
