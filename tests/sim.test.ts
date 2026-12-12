import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runAuto } from '../src/sim/autoplay';
import { BASE_MODS, Battle, type BattleInput, type Loadout } from '../src/sim/battle';
import { CANNON_Y, DT, KIND, LOOT_TIME, TOWER_Y } from '../src/sim/config';
import { gateLabel, newGate, passGate } from '../src/sim/gates';
import {
  breakerCap, breakerHp, generateRow, isHarmful, isMul, LANE_COUNT, type LaneContent, laneOf, laneX, layoutSeed, type Recipe,
} from '../src/sim/lanes';
import { Rng } from '../src/sim/rng';
import { DIFFICULTIES, DIFFICULTY } from '../src/sim/config';
import { type LevelDef, LEVELS, starTargets } from '../src/sim/levels';
import { computeScore, computeStars } from '../src/sim/scoring';
import { F_CHILL, SIDE_BLUE, SIDE_RED } from '../src/sim/units';

const POP: Loadout = { launcher: 'popgun', mob: 'pip', champion: null };

/** A bare test level: no gates, no spawns unless given. */
function level(over: Partial<LevelDef> = {}): LevelDef {
  return { id: 0, world: 0, name: 'Test', tip: '', towerHp: 50, par: 30, recipe: null, lanes: [0], trickle: [], waves: [], waveLoop: 0, loot: { gold: 100, bricks: 10 }, ...over };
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
    assert.equal(gateLabel(g), '/3');
  });

  it('clones cannot retrigger the gate that made them', () => {
    const b = battle(level({ towerHp: 9999 }));
    b.spawnItem(1, { k: 'gate', type: 'mul', value: 3 }, 4);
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
  it('has 15 levels in 3 worlds, each with a lane recipe', () => {
    assert.equal(LEVELS.length, 15);
    LEVELS.forEach((lv, i) => {
      assert.equal(lv.id, i);
      assert.equal(lv.world, Math.floor(i / 5));
      assert.ok(lv.recipe, `${lv.name} has a recipe`);
      for (const x of lv.lanes) assert.ok(Math.abs(x) < 4.5, `${lv.name} red lane x`);
    });
    assert.ok(TOWER_Y > 14);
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

/** A lane level with no random rows (all-empty recipe) so tests can place items by hand. */
function laneLevel(scroll: number): LevelDef {
  const recipe: Recipe = { rowEvery: 1000, scroll, weights: { empty: 1 }, mul: [2, 2], add: [5, 5], sub: [5, 5], div: [2, 2] };
  return level({ towerHp: 9999, recipe });
}

function contentKey(c: LaneContent): string {
  return c.k === 'gate' ? c.type + c.value : c.k;
}

describe('lanes', () => {
  it('maps lanes to x and back', () => {
    for (let l = 0; l < LANE_COUNT; l++) assert.equal(laneOf(laneX(l)), l);
    assert.equal(laneOf(-4.4), 0);
    assert.equal(laneOf(4.4), 2);
  });

  it('every generated row leaves a safe lane and never repeats a multiply gate in a lane', () => {
    for (const lv of LEVELS) {
      const recipe = lv.recipe;
      assert.ok(recipe);
      for (const diff of DIFFICULTIES) {
        const rng = new Rng(layoutSeed(lv.id, diff));
        let prev: LaneContent[] | null = null;
        for (let r = 0; r < 400; r++) {
          const row = generateRow(rng, recipe, DIFFICULTY[diff], prev);
          assert.equal(row.length, 3);
          assert.ok(!row.every(isHarmful), `${lv.name}/${diff} row ${r}: three bad lanes`);
          for (let l = 0; l < 3; l++) assert.ok(!(isMul(row[l]) && isMul(prev?.[l])), `${lv.name}/${diff}: repeated multiply`);
          for (const c of row) if (c.k === 'gate' && c.type === 'div') assert.ok(c.value >= 2 && c.value <= 6);
          prev = row;
        }
      }
    }
  });

  it('Hard deals more and bigger red gates than Easy', () => {
    const lv = LEVELS[9];
    assert.ok(lv?.recipe);
    const stats = (diff: 'easy' | 'hard'): { bad: number; subTotal: number } => {
      const rng = new Rng(layoutSeed(lv.id, diff));
      let bad = 0;
      let subTotal = 0;
      let prev: LaneContent[] | null = null;
      for (let r = 0; r < 600; r++) {
        const row = generateRow(rng, lv.recipe ?? { rowEvery: 1, scroll: 1, weights: {}, mul: [2, 2], add: [1, 1], sub: [1, 1], div: [2, 2] }, DIFFICULTY[diff], prev);
        for (const c of row) {
          if (isHarmful(c)) bad++;
          if (c.k === 'gate' && c.type === 'sub') subTotal += c.value;
        }
        prev = row;
      }
      return { bad, subTotal };
    };
    const e = stats('easy');
    const h = stats('hard');
    assert.ok(h.bad > e.bad * 1.2, `hard ${h.bad} vs easy ${e.bad}`);
    assert.ok(h.subTotal > e.subTotal * 1.5);
  });

  it('deals the same rows for a level and difficulty whatever the player does', () => {
    const base = LEVELS[7];
    assert.ok(base);
    const lv = { ...base, trickle: [], waves: [] };
    const seen = (b: Battle, input: (t: number) => { fire: boolean; aimX: number }): string[] => {
      for (let t = 0; t < 30 * 40; t++) b.step(input(t));
      return b.dealt.map((row) => row.map(contentKey).join(','));
    };
    const a = seen(new Battle({ level: lv, difficulty: 'hard', loadout: POP, mods: BASE_MODS, seed: 1 }), () => ({ fire: false, aimX: 0 }));
    const b = seen(new Battle({ level: lv, difficulty: 'hard', loadout: POP, mods: BASE_MODS, seed: 99 }), (t) => ({ fire: true, aimX: Math.sin(t / 20) * 4 }));
    assert.ok(a.length > 15);
    assert.deepEqual(a, b);
    const n = seen(new Battle({ level: lv, difficulty: 'normal', loadout: POP, mods: BASE_MODS, seed: 1 }), () => ({ fire: false, aimX: 0 }));
    assert.notDeepEqual(a, n, 'another difficulty deals other rows');
  });

  it('a gate scrolling down meets the stream lower than where it started', () => {
    const b = battle(laneLevel(2));
    const it = b.spawnItem(1, { k: 'gate', type: 'mul', value: 3 }, 9);
    assert.ok(it);
    b.step({ fire: true, aimX: 0 });
    let metAt = -1;
    for (let t = 0; t < 30 * 4; t++) {
      b.step({ fire: false, aimX: 0 });
      for (const e of b.events) if (e.t === 'gate') metAt = e.y;
    }
    assert.equal(b.crowd, 3);
    assert.ok(metAt > 2 && metAt < 8.5, `met at ${metAt}`);
  });

  it('a unit outside the gate span misses a gate in another lane', () => {
    const b = battle(laneLevel(1.5));
    b.spawnItem(0, { k: 'gate', type: 'mul', value: 3 }, 7);
    b.step({ fire: true, aimX: 3 });
    for (let t = 0; t < 30 * 4; t++) b.step({ fire: false, aimX: 3 });
    assert.equal(b.crowd, 1);
  });

  it('nothing spawns into a lane held by a breaker, and items already there are crushed by it', () => {
    const b = battle(laneLevel(2));
    b.spawnBreaker(0, 6, 50);
    const it = b.spawnItem(0, { k: 'gate', type: 'mul', value: 2 }, 9);
    assert.ok(it);
    for (let t = 0; t < 30 * 3; t++) b.step({ fire: false, aimX: 0 });
    assert.equal(it.alive, false);
    const lv = { ...(LEVELS[3] ?? level()), trickle: [], waves: [] };
    const b2 = new Battle({ level: lv, difficulty: 'normal', loadout: POP, mods: BASE_MODS, seed: 1 });
    for (let t = 0; t < 30 * 60; t++) {
      b2.step({ fire: false, aimX: 0 });
      for (const br of b2.breakers) {
        for (const x of b2.items) assert.ok(!(x.alive && x.lane === br.lane && Math.abs(x.y - br.y) < 0.7), 'item inside a breaker');
      }
    }
  });

  it('scrolled-out items are freed and their slot bit cleared for reuse', () => {
    const b = battle(laneLevel(3));
    const it = b.spawnItem(1, { k: 'gate', type: 'mul', value: 2 }, 5);
    assert.ok(it);
    for (let t = 0; t < 30 * 3; t++) b.step({ fire: false, aimX: 0 });
    assert.equal(it.alive, false);
  });
});

describe('breaker blocks', () => {
  it('each unit chips its attack off and is used up; at 0 the block shatters and pays gold', () => {
    const b = battle(laneLevel(0));
    const br = b.spawnBreaker(1, 6, 5);
    const s = b.spawnMob(SIDE_BLUE, 'pip', 0, 5.2, 0);
    b.units.count[s] = 3;
    b.step({ fire: false, aimX: 0 });
    for (let t = 0; t < 10; t++) b.step({ fire: false, aimX: 0 });
    assert.equal(br.hp, 2);
    assert.equal(b.crowd, 0);
    const s2 = b.spawnMob(SIDE_BLUE, 'pip', 0, 5.2, 0);
    b.units.count[s2] = 4;
    let broke = false;
    for (let t = 0; t < 10; t++) {
      b.step({ fire: false, aimX: 0 });
      if (b.events.some((e) => e.t === 'breakerBreak')) broke = true;
    }
    assert.ok(broke);
    assert.equal(br.alive, false);
    assert.equal(b.crowd, 2, 'the rest of the stack walks on');
    assert.ok(b.stats.gold > 0);
    assert.equal(b.breakers.length, 0);
  });

  it('a 3-attack knight chips 3', () => {
    const b = battle(laneLevel(0));
    const br = b.spawnBreaker(1, 6, 10);
    b.spawnMob(SIDE_BLUE, 'knight', 0, 5.2, 0);
    for (let t = 0; t < 12; t++) b.step({ fire: false, aimX: 0 });
    assert.equal(br.hp, 7);
  });

  it('reds walking down are stopped by blocks too', () => {
    const b = battle(laneLevel(0));
    const br = b.spawnBreaker(0, 6, 4);
    b.spawnMob(SIDE_RED, 'pip', laneX(0), 6.8, 0);
    for (let t = 0; t < 30 * 2; t++) b.step({ fire: false, aimX: 0 });
    assert.equal(br.hp, 3);
    assert.equal(b.redEntities, 0);
  });

  it('never holds blocks in all three lanes and caps block HP', () => {
    for (const lv of LEVELS) {
      if (!lv.recipe?.breakers) continue;
      const b = new Battle({ level: { ...lv, towerHp: 1e9 }, difficulty: 'hard', loadout: POP, mods: BASE_MODS, seed: 4 });
      for (let t = 0; t < 30 * 90 && !b.over; t++) {
        b.step({ fire: t % 90 < 60, aimX: laneX(Math.floor(t / 300) % 3) });
        const alive = b.breakers.filter((x) => x.alive);
        assert.ok(alive.length <= 2, `${lv.name}: ${alive.length} blocks`);
        assert.ok(new Set(alive.map((x) => x.lane)).size === alive.length);
        for (const x of alive) assert.ok(x.maxHp <= breakerCap(lv.world), `${lv.name}: hp ${x.maxHp}`);
      }
    }
    const rng = new Rng(3);
    for (let i = 0; i < 200; i++) assert.ok(breakerHp(rng, { first: 0, every: 1, hp: [500, 900] }, DIFFICULTY.hard, 0) <= breakerCap(0));
  });
});
