/*
 * Balance report: runs every level on every difficulty with the scripted player
 * and a progression roughly matching where a player would be. `npm run balance`.
 * `npm run balance -- 0.5` lowers the scripted player's skill; `-- measure` prints
 * each level's tower damage per second on Normal (with an unbreakable tower) and
 * the tower HP that would make a perfect run take 60% of par.
 */

import { BASE_MODS, Battle, type BattleMods, type Loadout } from '../src/sim/battle';
import { CHAMPION_ORDER, CHAMPIONS, DIFFICULTIES, type Difficulty, type LauncherId } from '../src/sim/config';
import { LEVELS, starTargets } from '../src/sim/levels';
import { autoplayInput, runAuto } from '../src/sim/autoplay';
import { computeScore, computeStars } from '../src/sim/scoring';

const launcherFor = (world: number): LauncherId => (world === 0 ? 'popgun' : world === 1 ? 'rattler' : 'trident');

/** Upgrades a player plausibly has by then; Hard comes later (after a Normal win), with a few more. */
function modsFor(world: number, difficulty: Difficulty = 'normal'): BattleMods {
  const extra = difficulty === 'hard' ? 1 : 0;
  return {
    ...BASE_MODS,
    fireRateMul: 1 + 0.05 * Math.min(4, world + 1 + extra),
    champMul: 1 + 0.15 * (world + extra),
    ultUnlocked: world + extra >= 1,
    mobTier: Math.min(3, (world >= 2 ? 1 : 0) + extra),
  };
}

function loadoutFor(levelId: number, world: number): Loadout {
  const champion = [...CHAMPION_ORDER].reverse().find((c) => levelId >= CHAMPIONS[c].unlockLevel) ?? null;
  return { launcher: launcherFor(world), mob: 'pip', champion };
}

const arg = process.argv[2] ?? '1';
if (arg === 'measure') {
  for (const level of LEVELS) {
    const lv = { ...level, towerHp: 1e9, shield: 0 };
    const b = new Battle({ level: lv, difficulty: 'normal', loadout: loadoutFor(level.id, level.world), mods: modsFor(level.world), seed: 7 });
    const secs = level.par * 0.6;
    for (let t = 0; t < secs * 30 && !b.over; t++) b.step(autoplayInput(b));
    const dps = b.stats.towerDamage / Math.max(1, b.time);
    console.log(`L${level.id + 1} ${level.name.padEnd(18)} ${b.phase.padEnd(6)} dps=${dps.toFixed(1).padStart(6)} suggestHp=${Math.round((dps * secs - (level.shield ?? 0)) / 50) * 50} now=${level.towerHp}`);
  }
} else {
  const skill = Number(arg);
  for (const level of LEVELS) {
    const row: string[] = [];
    for (const difficulty of DIFFICULTIES) {
      const b = runAuto(new Battle({ level, difficulty, loadout: loadoutFor(level.id, level.world), mods: modsFor(level.world, difficulty), seed: 7 }), { skill });
      const res = b.result();
      const score = computeScore(res);
      const stars = computeStars(res.won, score.total, starTargets(level, difficulty));
      row.push(
        `${difficulty.padEnd(6)} ${b.phase.padEnd(6)} t=${res.time.toFixed(0).padStart(3)}/${b.par} score=${String(score.total).padStart(4)} ` +
          `(spd ${score.speed} eff ${score.efficiency} safe ${score.safety} loot ${score.loot}) ${'*'.repeat(stars).padEnd(3)} tw=${Math.round(b.tower.hp)}/${b.tower.maxHp}`,
      );
    }
    console.log(`L${level.id + 1} ${level.name}`);
    for (const r of row) console.log('   ' + r);
  }
}
