/*
 * Score and stars.
 * Victory 1000 + Speed (20 per second under par) + Efficiency (tower damage per unit
 * fired x 500, max 500) + Safety (500 - 100 per red entering the danger band, min 0)
 * + loot collected (gold + 5 per brick). 1 star = win; 2 and 3 stars at per-level targets.
 */

export interface BattleStats {
  won: boolean;
  /** Seconds from start to tower destruction (or defeat). */
  time: number;
  par: number;
  unitsFired: number;
  towerDamage: number;
  dangerEntries: number;
  gold: number;
  bricks: number;
}

export interface ScoreBreakdown {
  victory: number;
  speed: number;
  efficiency: number;
  safety: number;
  loot: number;
  total: number;
}

export const SCORE = {
  victory: 1000,
  speedPerSec: 20,
  efficiencyMax: 500,
  safetyMax: 500,
  safetyPerRed: 100,
  perBrick: 5,
} as const;

export function computeScore(s: BattleStats): ScoreBreakdown {
  if (!s.won) return { victory: 0, speed: 0, efficiency: 0, safety: 0, loot: 0, total: 0 };
  const victory = SCORE.victory;
  const speed = Math.max(0, Math.floor((s.par - s.time) * SCORE.speedPerSec));
  const ratio = s.unitsFired > 0 ? s.towerDamage / s.unitsFired : 0;
  const efficiency = Math.min(SCORE.efficiencyMax, Math.floor(ratio * SCORE.efficiencyMax));
  const safety = Math.max(0, SCORE.safetyMax - SCORE.safetyPerRed * s.dangerEntries);
  const loot = Math.floor(s.gold + s.bricks * SCORE.perBrick);
  return { victory, speed, efficiency, safety, loot, total: victory + speed + efficiency + safety + loot };
}

/** 0 on defeat, 1 for a win, 2 and 3 at the score targets. */
export function computeStars(won: boolean, total: number, targets: readonly [number, number]): number {
  if (!won) return 0;
  if (total >= targets[1]) return 3;
  if (total >= targets[0]) return 2;
  return 1;
}
