/*
 * A simple scripted player for tests, balance runs and the menu backdrop: holds
 * fire, aims at the lane with the best upcoming gates (avoiding breakers and bad
 * gates), defends against reds near the danger band, and releases briefly to
 * launch the champion when its meter is full.
 */

import type { Battle, BattleInput } from './battle';
import { DANGER_Y } from './config';
import { LANE_COUNT, laneX } from './lanes';
import { SIDE_RED } from './units';

export interface AutoplayOptions {
  /** 0..1: how well it reads the lanes (0 = always the centre lane). */
  skill: number;
}

/** How attractive each lane is right now (higher is better). */
export function laneScores(b: Battle): number[] {
  const scores: number[] = [];
  for (let l = 0; l < LANE_COUNT; l++) scores.push(0);
  for (const it of b.items) {
    if (!it.alive || it.y < 2.2) continue;
    // Nearer items matter more; far ones will change before the stream gets there.
    const w = 1 / (1 + Math.max(0, it.y - 4) * 0.12);
    let v = 0;
    const c = it.c;
    if (c.k === 'gate' && it.gate) {
      const g = it.gate;
      if (!g.active) v = 0;
      else if (g.type === 'mul') v = 10 * g.value;
      else if (g.type === 'add') v = Math.min(g.pool, 30) * 0.8;
      else if (g.type === 'sub') v = -Math.min(g.pool, 30) * 1.2;
      else v = -8 * g.value;
    } else if (c.k === 'blade') v = -18;
    else if (c.k === 'field') v = -9;
    scores[it.lane] = (scores[it.lane] ?? 0) + v * w;
  }
  for (const br of b.breakers) {
    if (br.alive) scores[br.lane] = (scores[br.lane] ?? 0) - 6 - br.hp * 0.25;
  }
  return scores;
}

export function autoplayInput(b: Battle, opt: AutoplayOptions = { skill: 1 }): BattleInput {
  const u = b.units;
  let threatX = 0;
  let threatY = Infinity;
  for (let i = 0; i < u.n; i++) {
    if (u.side[i] !== SIDE_RED) continue;
    const y = u.y[i] ?? 0;
    if (y < threatY) {
      threatY = y;
      threatX = u.x[i] ?? 0;
    }
  }
  let aim = 0;
  if (threatY < DANGER_Y + 3.5) {
    aim = threatX;
  } else if (opt.skill > 0) {
    const s = laneScores(b);
    let best = 1;
    for (let l = 0; l < LANE_COUNT; l++) if ((s[l] ?? 0) > (s[best] ?? 0) + 0.5) best = l;
    aim = laneX(best) * opt.skill;
  }
  const launch = b.loadout.champion !== null && b.meter >= b.meterMax && b.tick % 2 === 0;
  return { fire: !launch, aimX: aim };
}

/** Runs a battle to the end (or a time limit) with the autoplayer. */
export function runAuto(b: Battle, opt?: AutoplayOptions, maxSeconds = 240): Battle {
  const limit = maxSeconds * 30;
  for (let t = 0; t < limit && !b.over; t++) b.step(autoplayInput(b, opt));
  return b;
}
