import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyOutcome, battleMods, buildingCost, buyCard, cardCost, cardRefusal, championUnlocked, difficultyUnlocked, launcherUnlocked,
  levelUnlocked, newSave, sanitizeSave, type SaveData, upgradeBuilding, upgradeRefusal, validLoadout,
} from '../src/sim/economy';
import { LEVELS } from '../src/sim/levels';
import type { ScoreBreakdown } from '../src/sim/scoring';

const SCORE: ScoreBreakdown = { victory: 1000, speed: 100, efficiency: 300, safety: 500, loot: 150, total: 2050 };

function rich(): SaveData {
  return { ...newSave(), gold: 100000, bricks: 100000 };
}

describe('buildings', () => {
  it('Command Hall 2 costs 40 bricks + 300 gold', () => {
    assert.deepEqual(buildingCost('hall', 1), { gold: 300, bricks: 40 });
    const s = upgradeBuilding({ ...newSave(), gold: 300, bricks: 40 }, 'hall');
    assert.equal(s.buildings.hall, 2);
    assert.equal(s.gold, 0);
    assert.equal(s.bricks, 0);
  });

  it('refuses without enough gold or bricks', () => {
    assert.equal(upgradeRefusal({ ...newSave(), gold: 299, bricks: 40 }, 'hall'), 'gold');
    assert.equal(upgradeRefusal({ ...newSave(), gold: 300, bricks: 39 }, 'hall'), 'bricks');
    const s = newSave();
    assert.equal(upgradeBuilding(s, 'hall'), s);
  });

  it('the Command Hall caps other buildings', () => {
    let s = rich();
    s = upgradeBuilding(s, 'forge');
    assert.equal(s.buildings.forge, 1);
    assert.equal(upgradeRefusal(s, 'forge'), 'hall');
    s = upgradeBuilding(s, 'hall');
    s = upgradeBuilding(s, 'forge');
    assert.equal(s.buildings.forge, 2);
  });

  it('stops at max level', () => {
    let s = rich();
    for (let i = 0; i < 10; i++) s = upgradeBuilding(s, 'hall');
    assert.equal(s.buildings.hall, 5);
    assert.equal(upgradeRefusal(s, 'hall'), 'max');
  });

  it('Forge levels unlock launchers; Hall 3 unlocks ultimates; Mint adds gold', () => {
    let s = rich();
    assert.equal(launcherUnlocked(s, 'rattler'), false);
    s = upgradeBuilding(s, 'forge');
    assert.equal(launcherUnlocked(s, 'rattler'), true);
    assert.equal(battleMods(s, s.loadout).ultUnlocked, false);
    s = upgradeBuilding(upgradeBuilding(s, 'hall'), 'hall');
    s = upgradeBuilding(s, 'mint');
    const m = battleMods(s, s.loadout);
    assert.equal(m.ultUnlocked, true);
    assert.ok(Math.abs(m.goldMul - 1.1) < 1e-9);
    assert.ok(Math.abs(m.fireRateMul - 1.05) < 1e-9);
  });

  it('World 1 loot buys about two upgrades', () => {
    const gold = LEVELS.slice(0, 5).reduce((a, l) => a + l.loot.gold, 0);
    const bricks = LEVELS.slice(0, 5).reduce((a, l) => a + l.loot.bricks, 0);
    let s: SaveData = { ...newSave(), gold, bricks };
    s = upgradeBuilding(s, 'forge');
    s = upgradeBuilding(s, 'hall');
    assert.equal(s.buildings.forge, 1);
    assert.equal(s.buildings.hall, 2);
    assert.ok(upgradeRefusal(s, 'forge') !== null, 'a third big upgrade is out of reach');
  });
});

describe('cards', () => {
  it('a Rare card costs 250 gold and needs Barracks 2', () => {
    assert.equal(cardCost('pip', 1), 250);
    let s = rich();
    assert.equal(cardRefusal(s, 'pip'), 'barracks');
    s = upgradeBuilding(upgradeBuilding(s, 'hall'), 'barracks');
    s = buyCard(s, 'pip');
    assert.equal(s.cards.pip, 1);
    assert.equal(s.gold, 100000 - 300 - 250 - 250);
  });

  it('locked mobs cannot be upgraded; champion cards cost more', () => {
    assert.equal(cardRefusal(rich(), 'bear'), 'locked');
    assert.ok(cardCost('gus', 1) > cardCost('pip', 1));
  });

  it('card tiers raise mob strength', () => {
    const s = { ...newSave(), cards: { ...newSave().cards, pip: 2 } };
    assert.equal(battleMods(s, s.loadout).mobTier, 2);
  });
});

describe('progress', () => {
  it('opens levels in order and Hard after a Normal win', () => {
    let s = newSave();
    assert.equal(levelUnlocked(s, 0), true);
    assert.equal(levelUnlocked(s, 1), false);
    assert.equal(difficultyUnlocked(s, 0, 'hard'), false);
    const r = applyOutcome(s, 0, 'normal', { won: true, score: SCORE, stars: 2, gold: 80, bricks: 9 });
    s = r.save;
    assert.equal(r.unlockedLevel, 1);
    assert.equal(levelUnlocked(s, 1), true);
    assert.equal(difficultyUnlocked(s, 0, 'hard'), true);
    assert.equal(s.gold, 80);
    assert.equal(s.bricks, 9);
  });

  it('keeps the best score and stars per level and difficulty', () => {
    let s = applyOutcome(newSave(), 0, 'normal', { won: true, score: SCORE, stars: 3, gold: 0, bricks: 0 }).save;
    const worse = applyOutcome(s, 0, 'normal', { won: true, score: { ...SCORE, total: 1200 }, stars: 1, gold: 0, bricks: 0 });
    s = worse.save;
    assert.equal(worse.newBest, false);
    assert.deepEqual(s.records['0:normal'], { best: 2050, stars: 3 });
    s = applyOutcome(s, 0, 'normal', { won: false, score: { ...SCORE, total: 0 }, stars: 0, gold: 0, bricks: 0 }).save;
    assert.deepEqual(s.records['0:normal'], { best: 2050, stars: 3 });
  });

  it('champions unlock as levels are reached', () => {
    let s = newSave();
    assert.equal(championUnlocked(s, 'gus'), false);
    for (let i = 0; i < 4; i++) s = applyOutcome(s, i, 'easy', { won: true, score: SCORE, stars: 1, gold: 0, bricks: 0 }).save;
    assert.equal(championUnlocked(s, 'gus'), true);
    assert.equal(championUnlocked(s, 'zaplynx'), false);
    assert.equal(validLoadout(s).champion, 'gus');
  });

  it('sanitizes untrusted saves', () => {
    const s = sanitizeSave({ gold: -5, bricks: 'x', buildings: { hall: 99, forge: -2 }, cards: { pip: 7 }, records: { '0:normal': { best: 10, stars: 9 }, junk: 1 }, loadout: { launcher: 'laser', mob: 'bear', champion: 'gus' }, muted: true });
    assert.equal(s.gold, 0);
    assert.equal(s.bricks, 0);
    assert.equal(s.buildings.hall, 5);
    assert.equal(s.buildings.forge, 0);
    assert.equal(s.cards.pip, 3);
    assert.deepEqual(s.records, { '0:normal': { best: 10, stars: 3 } });
    assert.equal(s.loadout.launcher, 'popgun');
    assert.equal(s.loadout.mob, 'bear');
    assert.equal(s.loadout.champion, 'gus');
    assert.equal(s.muted, true);
    assert.deepEqual(sanitizeSave(null), newSave());
  });
});
