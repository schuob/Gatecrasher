/*
 * A simple scripted player for tests and balance runs: holds fire, aims at the
 * best open multiplier gate, defends against reds near the danger band, and
 * releases briefly to launch the champion when its meter is full.
 */

import type { Battle, BattleInput } from './battle';
import { DANGER_Y } from './config';
import { SIDE_RED } from './units';

export interface AutoplayOptions {
  /** 0..1: how well it picks gates (0 = always centre). */
  skill: number;
}

export function autoplayInput(b: Battle, opt: AutoplayOptions = { skill: 1 }): BattleInput {
  const u = b.units;
  // Threat: the lowest red near the bottom.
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
    // Best good gate in the lowest row that still has one.
    let best = -Infinity;
    b.level.gates.forEach((g, k) => {
      const rt = b.gates[k];
      if (!rt || !rt.active) return;
      let v = 0;
      if (rt.type === 'mul') v = rt.value * 10;
      else if (rt.type === 'add') v = Math.min(rt.pool, 20);
      else return;
      v -= g.y * 0.8;
      if (v > best) {
        best = v;
        aim = (b.gateX[k] ?? g.x) * opt.skill;
      }
    });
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
