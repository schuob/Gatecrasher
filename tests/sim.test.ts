import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runAuto } from '../src/sim/autoplay';
import { BASE_MODS, Battle, type BattleInput, type Loadout } from '../src/sim/battle';
import { CANNON_Y, DT, KIND, LOOT_TIME, TOWER_Y } from '../src/sim/config';
import { gateLabel, newGate, passGate } from '../src/sim/gates';
import { type LevelDef, LEVELS, starTargets } from '../src/sim/levels';
import { computeScore, computeStars } from '../src/sim/scoring';
import { F_CHILL, SIDE_BLUE, SIDE_RED } from '../src/sim/units';

const POP: Loadout = { launcher: 'popgun', mob: 'pip', champion: null };

/** A bare test level: no gates, no spawns unless given. */
function level(over: Partial<LevelDef> = {}): LevelDef {
  return { id: 0, world: 0, name: 'Test', tip: '', towerHp: 50, par: 30, gates: [], lanes: [0], trickle: [], waves: [], waveLoop: 0, loot: { gold: 100, bricks: 10 }, ...over };
}

function battle(lv: LevelDef, loadout: Loadout = POP): Battle {
  return new Battle({ level: lv, difficulty: 'normal', loadout, mods: BASE_MODS, seed: 3 });
}

function run(b: Battle, seconds: number, input: BattleInput = { fire: false, aimX: 0 }): void {
  for (let t = 0; t < seconds / DT && !b.over; t++) b.step(input);
}

describe('gate math', () => {
  it('xN multiplies every passing unit', () => {
    const g = newGate('mul', 3);
    assert.deepEqual(passGate(g, 1), { pass: 1, extra: 2, usedIgnore: false });
    assert.deepEqual(passGate(g, 5), { pass: 5, extra: 10, usedIgnore: false });
    assert.equal(g.active, true);
  });

  it('+N hands out one bonus per unit until the pool is empty, then greys out', () => {
    const g = newGate('add', 3);
    assert.equal(passGate(g, 1).extra, 1);
    assert.equal(gateLabel(g), '+2');
    assert.equal(passGate(g, 5).extra, 2);
    assert.equal(g.active, false);
    assert.equal(passGate(g, 4).extra, 0);
    assert.equal(passGate(g, 4).pass, 4);
  });

  it('-N absorbs the next N units, then greys out', () => {
    const g = newGate('sub', 4);
    assert.equal(passGate(g, 1).pass, 0);
    assert.equal(passGate(g, 5).pass, 2);
    assert.equal(g.active, false);
    assert.equal(passGate(g, 3).pass, 3);
  });

  it('an Iron Knight walks through a minus gate without using its pool', () => {
    const g = newGate('sub', 4);
    const r = passGate(g, 1, true);
    assert.equal(r.pass, 1);
    assert.equal(r.usedIgnore, true);
    assert.equal(g.pool, 4);
  });

  it('/N lets only every Nth unit through', () => {
    const g = newGate('div', 3);
    const passed = [1, 1, 1, 1, 1, 1].map(() => passGate(g, 1).pass);
    assert.deepEqual(passed, [0, 0, 1, 0, 0, 1]);
    assert.equal(passGate(g, 7).pass, 2);
    assert.equal(gateLabel(g), '÷3');
  });

  it('clones cannot retrigger the gate that made them', () => {
    const b = battle(level({ towerHp: 9999, gates: [{ type: 'mul', value: 3, x: 0, y: 4, w: 4 }] }));
    b.step({ fire: true, aimX: 0 });
    run(b, 0.3, { fire: false, aimX: 0 });
    assert.equal(b.crowd, 1);
    run(b, 1.6);
    assert.equal(b.crowd, 3);
    run(b, 1);
    assert.equal(b.crowd, 3);
  });
});

describe('tug of war', () => {
  it('a 3-HP knight cancels three 1-HP grunts and dies', () => {
    const b = battle(level({ towerHp: 9999 }), { ...POP, mob: 'knight' });
    const k = b.spawnMob(SIDE_BLUE, 'knight', 0, 5, 0);
    for (let i = 0; i < 3; i++) b.spawnMob(SIDE_RED, 'pip', 0, 5.4 + i * 0.35, 0);
    assert.equal(b.units.total(k), 3);
    run(b, 1.5);
    assert.equal(b.redEntities, 0);
    assert.equal(b.blueEntities, 0);
  });

  it('a 3-HP knight survives two grunts with 1 HP left', () => {
    const b = battle(level({ towerHp: 9999 }));
    b.spawnMob(SIDE_BLUE, 'knight', 0, 5, 0);
    b.spawnMob(SIDE_RED, 'pip', 0, 5.4, 0);
    b.spawnMob(SIDE_RED, 'pip', 0, 5.8, 0);
    run(b, 1.5);
    assert.equal(b.redEntities, 0);
    assert.equal(b.blueEntities, 1);
    assert.ok(Math.abs(b.units.total(0) - 1) < 1e-4);
  });

  it('a stack trades member by member', () => {
    const b = battle(level({ towerHp: 9999 }));
    const s = b.spawnMob(SIDE_BLUE, 'pip', 0, 5, 0);
    b.units.count[s] = 10;
    b.spawnMob(SIDE_RED, 'bear', 0, 5.4, 0);
    run(b, 0.5);
    assert.equal(b.redEntities, 0);
    assert.equal(b.crowd, 5);
  });

  it('chilled reds shatter in one hit', () => {
    const b = battle(level({ towerHp: 9999 }));
    b.spawnMob(SIDE_BLUE, 'pip', 0, 5, 0);
    const r = b.spawnMob(SIDE_RED, 'brute', 0, 5.5, 0);
    b.units.slow[r] = 5;
    b.units.flags[r] = (b.units.flags[r] ?? 0) | F_CHILL;
    run(b, 0.5);
    assert.equal(b.redEntities, 0);
    assert.equal(b.crowd, 1);
  });
});

describe('win and loss', () => {
  it('units reaching the tower deal their attack; 0 HP starts the loot swarm, then a win', () => {
    const b = battle(level({ towerHp: 5 }));
    run(b, 1, { fire: true, aimX: 0 });
    assert.equal(b.phase, 'battle');
    run(b, 6, { fire: true, aimX: 0 });
    assert.ok(['loot', 'won'].includes(b.phase));
    assert.ok(b.stats.towerDamage >= 5);
    run(b, LOOT_TIME + 1, { fire: true, aimX: 0 });
    assert.equal(b.phase, 'won');
    assert.ok(b.stats.gold > 0, 'swarm collects some gold');
    assert.equal(b.result().won, true);
  });

  it('loses the moment a red reaches the cannon line', () => {
    const b = battle(level({ towerHp: 9999 }));
    b.spawnMob(SIDE_RED, 'pip', 0, CANNON_Y + 0.3, 0);
    run(b, 1);
    assert.equal(b.phase, 'lost');
    assert.equal(b.result().won, false);
  });

  it('counts reds entering the danger band', () => {
    const b = battle(level({ towerHp: 9999 }));
    b.spawnMob(SIDE_RED, 'pip', 3, 2.8, 0);
    run(b, 0.5);
    assert.equal(b.stats.dangerEntries, 1);
  });

  it('a player who never fires is overrun', () => {
    const b = battle(LEVELS[0] ?? level());
    run(b, 60);
    assert.equal(b.phase, 'lost');
  });

  it('releasing with a full meter launches the champion', () => {
    const b = battle(level({ towerHp: 9999 }), { ...POP, champion: 'gus' });
    run(b, 9, { fire: true, aimX: 0 });
    assert.equal(b.meter, b.meterMax);
    b.step({ fire: false, aimX: 0 });
    assert.equal(b.meter, 0);
    let champs = 0;
    for (let i = 0; i < b.units.n; i++) if (b.units.kind[i] === KIND.gus) champs++;
    assert.equal(champs, 1);
  });

  it('Mirror Legion doubles the blue crowd', () => {
    const b = battle(level({ towerHp: 9999 }), { ...POP, champion: 'echo' });
    for (let i = 0; i < 6; i++) b.spawnMob(SIDE_BLUE, 'pip', -3 + i, 3, 0);
    b.fireUlt('echo');
    b.step({ fire: false, aimX: 0 });
    assert.equal(b.crowd, 12);
  });
});

describe('scoring and stars', () => {
  it('adds victory, speed, efficiency, safety and loot', () => {
    const s = computeScore({ won: true, time: 20, par: 30, unitsFired: 100, towerDamage: 60, dangerEntries: 2, gold: 90, bricks: 8 });
    assert.deepEqual(s, { victory: 1000, speed: 200, efficiency: 300, safety: 300, loot: 130, total: 1930 });
  });

  it('caps efficiency and floors safety and speed', () => {
    const s = computeScore({ won: true, time: 50, par: 30, unitsFired: 10, towerDamage: 1000, dangerEntries: 9, gold: 0, bricks: 0 });
    assert.equal(s.speed, 0);
    assert.equal(s.efficiency, 500);
    assert.equal(s.safety, 0);
  });

  it('a defeat scores nothing', () => {
    assert.equal(computeScore({ won: false, time: 10, par: 30, unitsFired: 5, towerDamage: 5, dangerEntries: 0, gold: 50, bricks: 1 }).total, 0);
  });

  it('awards 1 star for a win and 2/3 at the targets', () => {
    assert.equal(computeStars(false, 9999, [2000, 2500]), 0);
    assert.equal(computeStars(true, 1500, [2000, 2500]), 1);
    assert.equal(computeStars(true, 2000, [2000, 2500]), 2);
    assert.equal(computeStars(true, 2600, [2000, 2500]), 3);
  });

  it('star targets rise with difficulty', () => {
    for (const lv of LEVELS) {
      const e = starTargets(lv, 'easy');
      const n = starTargets(lv, 'normal');
      const h = starTargets(lv, 'hard');
      assert.ok(e[0] < e[1] && n[0] < n[1] && h[0] < h[1]);
      assert.ok(h[1] > n[1] && n[1] >= e[1]);
    }
  });
});

describe('levels', () => {
  it('has 15 levels in 3 worlds with gates inside the lane', () => {
    assert.equal(LEVELS.length, 15);
    LEVELS.forEach((lv, i) => {
      assert.equal(lv.id, i);
      assert.equal(lv.world, Math.floor(i / 5));
      assert.ok(lv.gates.length <= 32);
      for (const g of lv.gates) {
        assert.ok(g.y > 2.6 && g.y < TOWER_Y - 1.5, `${lv.name} gate y`);
        assert.ok(Math.abs(g.x) + g.w / 2 <= 4.6, `${lv.name} gate x`);
      }
    });
  });

  it('every level is winnable on Normal by the scripted player', () => {
    for (const lv of LEVELS) {
      // Roughly the progression a player has by then: a better launcher, a champion, ultimates from World 2.
      const w = lv.world;
      const loadout: Loadout = { launcher: w === 0 ? 'popgun' : w === 1 ? 'rattler' : 'trident', mob: 'pip', champion: lv.id >= 4 ? 'gus' : null };
      const mods = { ...BASE_MODS, fireRateMul: 1 + 0.05 * (w + 1), champMul: 1 + 0.15 * w, ultUnlocked: w >= 1, mobTier: w >= 2 ? 1 : 0 };
      const b = runAuto(new Battle({ level: lv, difficulty: 'normal', loadout, mods, seed: 11 }));
      assert.equal(b.phase, 'won', `${lv.name}: ${b.phase} tower ${b.tower.hp}`);
    }
  });

  it('is deterministic for a seed', () => {
    const lv = LEVELS[6] ?? level();
    const a = runAuto(new Battle({ level: lv, difficulty: 'hard', loadout: POP, mods: BASE_MODS, seed: 5 }), undefined, 30);
    const b = runAuto(new Battle({ level: lv, difficulty: 'hard', loadout: POP, mods: BASE_MODS, seed: 5 }), undefined, 30);
    assert.equal(a.tick, b.tick);
    assert.equal(a.crowd, b.crowd);
    assert.equal(a.tower.hp, b.tower.hp);
    assert.equal(a.units.n, b.units.n);
  });
});
