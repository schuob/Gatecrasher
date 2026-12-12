/*
 * Balance report: runs every level on every difficulty with the scripted player
 * and a progression roughly matching where a player would be. `npm run balance`.
 */

import { BASE_MODS, Battle, type BattleMods, type Loadout } from '../src/sim/battle';
import { CHAMPION_ORDER, CHAMPIONS, DIFFICULTIES, type LauncherId } from '../src/sim/config';
import { LEVELS, starTargets } from '../src/sim/levels';
import { runAuto } from '../src/sim/autoplay';
import { computeScore, computeStars } from '../src/sim/scoring';

const launcherFor = (world: number): LauncherId => (world === 0 ? 'popgun' : world === 1 ? 'rattler' : 'trident');

function modsFor(world: number): BattleMods {
  return { ...BASE_MODS, fireRateMul: 1 + 0.05 * (world + 1), champMul: 1 + 0.15 * world, ultUnlocked: world >= 1, mobTier: world >= 2 ? 1 : 0 };
}

const skill = Number(process.argv[2] ?? '1');
for (const level of LEVELS) {
  const champion = [...CHAMPION_ORDER].reverse().find((c) => level.id >= CHAMPIONS[c].unlockLevel) ?? null;
  const loadout: Loadout = { launcher: launcherFor(level.world), mob: 'pip', champion };
  const row: string[] = [];
  for (const difficulty of DIFFICULTIES) {
    const b = runAuto(new Battle({ level, difficulty, loadout, mods: modsFor(level.world), seed: 7 }), { skill });
    const res = b.result();
    const score = computeScore(res);
    const stars = computeStars(res.won, score.total, starTargets(level, difficulty));
    row.push(
      `${difficulty.padEnd(6)} ${b.phase.padEnd(4)} t=${res.time.toFixed(0).padStart(3)} score=${String(score.total).padStart(4)} ` +
        `(spd ${score.speed} eff ${score.efficiency} safe ${score.safety} loot ${score.loot}) ${'*'.repeat(stars).padEnd(3)} tw=${b.tower.hp}/${b.tower.maxHp}`,
    );
  }
  console.log(`L${level.id + 1} ${level.name}`);
  for (const r of row) console.log('   ' + r);
}
