/*
 * One battle: a fixed-tick, deterministic simulation with no DOM or three.js.
 *
 * The cannon at the bottom fires blue units up the lane through gates and hazards;
 * the enemy tower at the top sends red waves down. Blue and red trade HP 1-for-1 on
 * contact. Blue units reaching the tower damage it; at 0 HP the tower bursts into
 * loot for 5 s. Any red reaching the cannon line loses the battle instantly.
 */

import {
  BLUE_BASE_SPEED, CANNON_SPEED, CANNON_Y, CHAMP, CHAMPIONS, type ChampionId, DANGER_Y, DIFFICULTY, type Difficulty,
  DT, FLAME, GIANT, HALF_W, KIND, LANE_LEN, LAUNCHERS, type LauncherId, LOOT_TIME, MAX_UNITS, MOBS, type MobId, type PlayerMobId,
  RED_BASE_SPEED, SOFT_CAP, SPAWN_DELAY, TIER_MUL, TOWER_REACH, TOWER_Y,
} from './config';
import { type GateRuntime, type GateType, newGate, passGate } from './gates';
import {
  BLADE_LEN, BREAKER_H, BREAKER_W, BREAKER_Y, breakerHp, DESPAWN_Y, FIELD_H, GATE_W, generateRow, LANE_COUNT, LANE_W, type LaneContent,
  laneX, layoutSeed, SPAWN_Y, WALL_LEN,
} from './lanes';
import { type LevelDef, parFor } from './levels';
import { Rng } from './rng';
import { type BattleStats } from './scoring';
import {
  F_CHAMP, F_CHILL, F_DEAD, F_FLY, F_GATES, F_GIANT, F_IGNORE, F_KNOCK, F_LEGEND, F_MINI, Grid, SIDE_BLUE, SIDE_RED, Units,
} from './units';

export interface Loadout {
  launcher: LauncherId;
  mob: PlayerMobId;
  champion: ChampionId | null;
}

/** Progression bonuses, derived from buildings and cards (see economy.ts). */
export interface BattleMods {
  /** Forge: +5% per level. */
  fireRateMul: number;
  /** Hero Shrine and champion card: champion HP and damage. */
  champMul: number;
  /** Hero Shrine: < 1 fills the champion meter faster. */
  meterMul: number;
  /** Command Hall Lv3. */
  ultUnlocked: boolean;
  /** Card tier (0..3) of the fielded mob and champion. */
  mobTier: number;
  champTier: number;
  /** Coin Mint: +10% gold per level. */
  goldMul: number;
}

export const BASE_MODS: BattleMods = { fireRateMul: 1, champMul: 1, meterMul: 1, ultUnlocked: false, mobTier: 0, champTier: 0, goldMul: 1 };

export interface BattleInput {
  fire: boolean;
  /** Where the cannon should slide to (sim x). */
  aimX: number;
}

export type BattleEvent =
  | { t: 'fire'; x: number; giant: boolean }
  | { t: 'gate'; item: number; type: GateType; value: number; x: number; y: number; good: boolean }
  | { t: 'breakerHit'; id: number; x: number; y: number; dmg: number }
  | { t: 'breakerBreak'; id: number; x: number; y: number; maxHp: number }
  | { t: 'breakerSpawn'; id: number; x: number; y: number }
  | { t: 'clash'; x: number; y: number; big: boolean }
  | { t: 'pop'; x: number; y: number }
  | { t: 'shrink'; x: number; y: number }
  | { t: 'towerHit'; x: number; dmg: number; shield: boolean }
  | { t: 'shieldBreak' }
  | { t: 'spawn'; x: number; y: number }
  | { t: 'champion'; kind: ChampionId; x: number }
  | { t: 'ult'; kind: ChampionId }
  | { t: 'zap'; pts: number[] }
  | { t: 'shatter'; x: number; y: number }
  | { t: 'danger'; x: number }
  | { t: 'coin'; x: number; y: number; brick: boolean }
  | { t: 'win'; x: number; y: number }
  | { t: 'lose'; x: number };

export type Phase = 'battle' | 'loot' | 'won' | 'lost';

export interface Tower {
  x: number;
  halfW: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  /** Seconds since the shield last took damage. */
  calm: number;
  /** Spawner stunned (s). */
  stun: number;
}

/** A gate or obstacle scrolling down one lane. */
export interface LaneItem {
  /** Unique per battle; 0 for a free slot. */
  id: number;
  alive: boolean;
  lane: number;
  x: number;
  y: number;
  py: number;
  c: LaneContent;
  gate: GateRuntime | null;
  /** Blade angle (radians). */
  angle: number;
}

/** A stationary block in a lane: soaks up units until its HP runs out. */
export interface Breaker {
  id: number;
  lane: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  alive: boolean;
}

/** Lane item slots; a unit remembers passed gates by slot bit, so at most 32. */
export const MAX_ITEMS = 32;
export const MAX_BREAKERS = 2;

export const MAX_PICKUPS = 160;

export class Pickups {
  n = 0;
  readonly x = new Float32Array(MAX_PICKUPS);
  readonly y = new Float32Array(MAX_PICKUPS);
  readonly sx = new Float32Array(MAX_PICKUPS);
  readonly sy = new Float32Array(MAX_PICKUPS);
  readonly tx = new Float32Array(MAX_PICKUPS);
  readonly ty = new Float32Array(MAX_PICKUPS);
  readonly value = new Float32Array(MAX_PICKUPS);
  readonly brick = new Uint8Array(MAX_PICKUPS);
  readonly alive = new Uint8Array(MAX_PICKUPS);
}

export interface BattleSetup {
  level: LevelDef;
  difficulty: Difficulty;
  loadout: Loadout;
  mods: BattleMods;
  seed?: number;
}

export const PICKUP_FLY = 0.6;
const CLASH_EVENTS = 40;
const GATE_EVENTS = 24;
const MAX_CLONES_PER_GATE = 10;
const TOWER_HALF_W = 1.5;
const SHIELD_CALM = 3;
const SHIELD_REGEN = 0.1;
const BLADE_REACH = 0.12;

export class Battle {
  readonly level: LevelDef;
  readonly difficulty: Difficulty;
  readonly loadout: Loadout;
  readonly mods: BattleMods;
  readonly units = new Units();
  readonly pickups = new Pickups();
  /** Lane item slots (see LaneItem). */
  readonly items: LaneItem[] = [];
  readonly breakers: Breaker[] = [];
  /** Seconds between rows and scroll speed after difficulty. */
  readonly rowEvery: number;
  readonly scroll: number;
  readonly tower: Tower;
  readonly rng: Rng;
  readonly par: number;
  readonly meterMax: number;
  readonly ultMax: number = CHAMP.ultDamage;
  readonly fireInterval: number;

  tick = 0;
  time = 0;
  phase: Phase = 'battle';
  events: BattleEvent[] = [];

  cannonX = 0;
  firing = false;
  private cooldown = 0;
  meter = 0;
  ult = 0;
  /** Whiteout freeze countdown (s), 0 when idle. */
  whiteout = 0;
  lootLeft = 0;

  /** Counts of live blue entities and the summed crowd (stack counts). */
  blueEntities = 0;
  redEntities = 0;
  crowd = 0;
  crowdX = 0;
  crowdY = 0;

  readonly stats = { unitsFired: 0, towerDamage: 0, dangerEntries: 0, gold: 0, bricks: 0, endTime: 0 };

  private spawnClock = 0;
  private readonly rowRng: Rng;
  private readonly breakerRng: Rng;
  private nextRow = Infinity;
  private nextBreaker = Infinity;
  private serial = 0;
  private lastRow: LaneContent[] | null = null;
  /** Every row the spawner has dealt, in order (fixed per level and difficulty). */
  readonly dealt: LaneContent[][] = [];
  private trickleNext: number[];
  private waveBase = 0;
  private waveDone: boolean[];
  private readonly rate: number;
  private readonly hpMul: number;
  private readonly redGrid = new Grid(1, HALF_W, LANE_LEN);
  private clashBudget = 0;
  private gateBudget = 0;

  constructor(setup: BattleSetup) {
    this.level = setup.level;
    this.difficulty = setup.difficulty;
    this.loadout = setup.loadout;
    this.mods = setup.mods;
    this.rng = new Rng(setup.seed ?? 1 + setup.level.id * 7919);
    const d = DIFFICULTY[setup.difficulty];
    this.rate = d.rateMul;
    this.hpMul = d.hpMul;
    this.par = parFor(setup.level, setup.difficulty);
    for (let s = 0; s < MAX_ITEMS; s++) {
      this.items.push({ id: 0, alive: false, lane: 0, x: 0, y: 0, py: 0, c: { k: 'empty' }, gate: null, angle: 0 });
    }
    const seed = layoutSeed(setup.level.id, setup.difficulty);
    this.rowRng = new Rng(seed);
    this.breakerRng = new Rng(seed ^ 0x9e3779b9);
    const recipe = setup.level.recipe;
    this.rowEvery = recipe ? recipe.rowEvery / d.rowMul : Infinity;
    this.scroll = recipe ? recipe.scroll * d.scrollMul : 0;
    this.nextBreaker = recipe?.breakers ? recipe.breakers.first : Infinity;
    if (recipe && this.scroll > 0) {
      // Fill the lanes so the first rows are already on their way.
      const gap = Math.max(0.5, this.rowEvery * this.scroll);
      const rows: number[] = [];
      for (let y = SPAWN_Y; y > 4.2; y -= gap) rows.push(y);
      for (let k = rows.length - 1; k >= 0; k--) this.spawnRow(rows[k] ?? SPAWN_Y);
      this.nextRow = this.rowEvery;
    }
    const hp = Math.round(setup.level.towerHp * this.hpMul);
    const sh = Math.round((setup.level.shield ?? 0) * this.hpMul);
    this.tower = { x: 0, halfW: TOWER_HALF_W, hp, maxHp: hp, shield: sh, maxShield: sh, calm: 0, stun: 0 };
    this.trickleNext = setup.level.trickle.map((t) => (t.start ?? t.every) / this.rate);
    this.waveDone = setup.level.waves.map(() => false);
    const L = LAUNCHERS[setup.loadout.launcher];
    this.fireInterval = 1 / (L.rate * setup.mods.fireRateMul);
    this.meterMax = Math.max(10, Math.round(CHAMP.meterShots * L.meterMul * setup.mods.meterMul));
  }

  get over(): boolean {
    return this.phase === 'won' || this.phase === 'lost';
  }

  /** Battle results for scoring (call once over). */
  result(): BattleStats {
    return {
      won: this.phase === 'won' || this.phase === 'loot',
      time: this.stats.endTime,
      par: this.par,
      unitsFired: this.stats.unitsFired,
      towerDamage: this.stats.towerDamage,
      dangerEntries: this.stats.dangerEntries,
      gold: Math.round(this.stats.gold),
      bricks: Math.round(this.stats.bricks),
    };
  }

  /** Advances one fixed tick. */
  step(input: BattleInput): void {
    this.events = [];
    if (this.over) return;
    this.tick++;
    this.time += DT;
    this.clashBudget = CLASH_EVENTS;
    this.gateBudget = GATE_EVENTS;
    const u = this.units;
    for (let i = 0; i < u.n; i++) {
      u.px[i] = u.x[i] ?? 0;
      u.py[i] = u.y[i] ?? 0;
    }
    this.updateCannon(input);
    if (this.phase === 'battle') {
      this.updateSpawner();
      this.updateFlame(input.fire);
    }
    this.updateLanes();
    this.move();
    this.hazards();
    this.breakerHits();
    this.champions();
    if (this.phase === 'battle') {
      this.combat();
      this.towerHits();
      this.redsAdvance();
      this.updateUlt();
    } else if (this.phase === 'loot') {
      this.collectLoot();
    }
    u.compact();
    this.census();
  }

  // ---- Cannon ----

  private updateCannon(input: BattleInput): void {
    const lim = HALF_W - 0.45;
    const target = Math.max(-lim, Math.min(lim, input.aimX));
    const dx = target - this.cannonX;
    const maxStep = CANNON_SPEED * DT;
    this.cannonX += Math.max(-maxStep, Math.min(maxStep, dx));
    const wasFiring = this.firing;
    this.firing = input.fire;
    if (input.fire) {
      this.cooldown -= DT;
      while (this.cooldown <= 0) {
        this.fireShot();
        this.cooldown += this.fireInterval;
      }
    } else {
      this.cooldown = Math.max(0, this.cooldown - DT);
      if (wasFiring && this.phase === 'battle' && this.loadout.champion && this.meter >= this.meterMax) {
        this.launchChampion(this.loadout.champion);
      }
    }
  }

  private fireShot(): void {
    const L = LAUNCHERS[this.loadout.launcher];
    for (let k = 0; k < L.fan; k++) {
      const vx = L.fanSpeed * (k - (L.fan - 1) / 2);
      const x = this.cannonX + this.rng.range(-L.jitter, L.jitter);
      const i = this.spawnMob(SIDE_BLUE, this.loadout.mob, x, CANNON_Y + 0.25, this.mods.mobTier, L.giant === true);
      if (i >= 0) this.units.vx[i] = vx;
    }
    this.stats.unitsFired += L.fan;
    if (this.loadout.champion && this.phase === 'battle') this.meter = Math.min(this.meterMax, this.meter + 1);
    this.events.push({ t: 'fire', x: this.cannonX, giant: L.giant === true });
  }

  private updateFlame(firing: boolean): void {
    if (!firing || !LAUNCHERS[this.loadout.launcher].flame) return;
    const u = this.units;
    const tan = Math.tan(FLAME.halfAngle);
    for (let i = 0; i < u.n; i++) {
      if (u.side[i] !== SIDE_RED || !u.alive(i)) continue;
      const dy = (u.y[i] ?? 0) - CANNON_Y;
      if (dy < 0 || dy > FLAME.range) continue;
      if (Math.abs((u.x[i] ?? 0) - this.cannonX) > dy * tan + 0.45) continue;
      if (this.hurt(i, FLAME.dps * DT)) this.clash(u.x[i] ?? 0, u.y[i] ?? 0, false);
    }
  }

  // ---- Spawning ----

  /** Adds a unit; returns its index or -1 when full. */
  spawnMob(side: number, mob: MobId, x: number, y: number, tier: number, giant = false): number {
    const u = this.units;
    if (u.n >= MAX_UNITS) return -1;
    const m = MOBS[mob];
    const i = u.n++;
    const tm = TIER_MUL[Math.max(0, Math.min(3, tier))] ?? 1;
    const hpMul = side === SIDE_RED ? this.hpMul : tm;
    const atkMul = side === SIDE_RED ? 1 : tm;
    let flags = 0;
    if (m.flying) flags |= F_FLY;
    if (m.ignoresMinus) flags |= F_IGNORE;
    if (m.knockback) flags |= F_KNOCK;
    if (tier >= 3 && side === SIDE_BLUE) flags |= F_LEGEND;
    const baseHp = giant ? GIANT.hp : m.hp;
    const baseAtk = giant ? GIANT.atk : m.atk;
    u.x[i] = x;
    u.y[i] = y;
    u.px[i] = x;
    u.py[i] = y;
    u.vx[i] = 0;
    u.maxHp[i] = baseHp * hpMul;
    u.hp[i] = baseHp * hpMul;
    u.atk[i] = baseAtk * atkMul;
    const sp = side === SIDE_BLUE ? BLUE_BASE_SPEED * m.speed * (giant ? GIANT.speedMul : 1) : RED_BASE_SPEED * m.speed * (this.level.redSpeed ?? 1);
    u.speed[i] = sp;
    u.radius[i] = m.radius * (giant ? GIANT.scale * 0.8 : 1);
    u.size[i] = giant ? GIANT.scale : 1;
    u.count[i] = 1;
    u.side[i] = side;
    u.kind[i] = KIND[mob];
    u.tier[i] = side === SIDE_BLUE ? tier : 0;
    u.flags[i] = flags | (giant ? F_GIANT : 0);
    u.gates[i] = 0;
    u.slow[i] = 0;
    u.freeze[i] = 0;
    u.abil[i] = 0;
    u.seed[i] = this.rng.next() * 6.283;
    if (side === SIDE_BLUE) this.blueEntities++;
    else this.redEntities++;
    return i;
  }

  private spawnChampion(kind: ChampionId, x: number, y: number): number {
    const u = this.units;
    if (u.n >= MAX_UNITS) return -1;
    const c = CHAMPIONS[kind];
    const i = u.n++;
    const mul = this.mods.champMul;
    u.x[i] = x;
    u.y[i] = y;
    u.px[i] = x;
    u.py[i] = y;
    u.vx[i] = 0;
    u.maxHp[i] = c.hp * mul;
    u.hp[i] = c.hp * mul;
    u.atk[i] = c.atk * mul;
    u.speed[i] = BLUE_BASE_SPEED * 0.5 * c.speed;
    u.radius[i] = c.radius;
    u.size[i] = 1;
    u.count[i] = 1;
    u.side[i] = SIDE_BLUE;
    u.kind[i] = KIND[kind];
    u.tier[i] = this.mods.champTier;
    u.flags[i] = F_CHAMP | (kind === 'echo' ? F_GATES : 0) | (this.mods.champTier >= 3 ? F_LEGEND : 0);
    u.gates[i] = 0;
    u.slow[i] = 0;
    u.freeze[i] = 0;
    u.abil[i] = 0.3;
    u.seed[i] = this.rng.next() * 6.283;
    this.blueEntities++;
    return i;
  }

  launchChampion(kind: ChampionId): void {
    this.meter = 0;
    this.spawnChampion(kind, this.cannonX, CANNON_Y + 0.4);
    this.events.push({ t: 'champion', kind, x: this.cannonX });
  }

  private updateSpawner(): void {
    const tw = this.tower;
    if (this.time < SPAWN_DELAY) return;
    if (tw.stun > 0) {
      tw.stun = Math.max(0, tw.stun - DT);
      return;
    }
    this.spawnClock += DT;
    const lv = this.level;
    lv.trickle.forEach((t, k) => {
      const next = this.trickleNext[k] ?? Infinity;
      if (this.spawnClock >= next) {
        this.spawnReds(t.kind, t.count, undefined);
        this.trickleNext[k] = next + t.every / this.rate;
      }
    });
    if (lv.waves.length === 0) return;
    const cycleT = this.spawnClock - this.waveBase;
    let all = true;
    lv.waves.forEach((w, k) => {
      if (this.waveDone[k]) return;
      if (cycleT >= w.at / this.rate) {
        this.waveDone[k] = true;
        this.spawnReds(w.kind, w.count, w.lane);
      } else all = false;
    });
    if (all && lv.waveLoop > 0 && cycleT >= lv.waveLoop / this.rate) {
      this.waveBase += lv.waveLoop / this.rate;
      this.waveDone.fill(false);
    }
  }

  private spawnReds(kind: MobId, count: number, lane: number | undefined): void {
    const lanes = this.level.lanes;
    const baseLane = lane ?? this.rng.int(lanes.length);
    const lx = lanes[baseLane] ?? 0;
    const y0 = TOWER_Y - 1.2;
    const cols = Math.min(5, Math.max(1, Math.ceil(Math.sqrt(count * 1.5))));
    const gap = MOBS[kind].radius * 2.3;
    for (let k = 0; k < count; k++) {
      const col = k % cols;
      const row = Math.floor(k / cols);
      const lim = HALF_W - 0.3;
      const x = Math.max(-lim, Math.min(lim, lx + (col - (cols - 1) / 2) * gap + this.rng.range(-0.08, 0.08)));
      const y = y0 + row * gap + this.rng.range(-0.05, 0.05);
      this.spawnMob(SIDE_RED, kind, x, y, 0);
    }
    this.events.push({ t: 'spawn', x: lx, y: y0 });
  }

  // ---- Movement ----

  // ---- Lanes ----

  /** Scrolls lane items, spawns rows and breakers on their timers. */
  private updateLanes(): void {
    for (const it of this.items) {
      if (!it.alive) continue;
      it.py = it.y;
      it.y -= this.scroll * DT;
      if (it.c.k === 'blade') it.angle += it.c.spin * DT;
      if (it.y < DESPAWN_Y) it.alive = false;
      // Items scrolling into a breaker are crushed by it.
      for (const b of this.breakers) if (b.alive && b.lane === it.lane && Math.abs(it.y - b.y) < BREAKER_H * 0.8) it.alive = false;
    }
    if (this.phase !== 'battle') return;
    if (this.time >= this.nextRow) {
      this.nextRow += this.rowEvery;
      this.spawnRow(SPAWN_Y);
    }
    const br = this.level.recipe?.breakers;
    if (br && this.time >= this.nextBreaker) {
      this.nextBreaker += br.every;
      // Always draw the same numbers so the sequence never depends on play.
      const rLane = this.breakerRng.next();
      const rY = this.breakerRng.next();
      const hp = breakerHp(this.breakerRng, br, DIFFICULTY[this.difficulty], this.level.world);
      const alive = this.breakers.filter((b) => b.alive);
      if (alive.length < MAX_BREAKERS) {
        const free = [0, 1, 2].filter((l) => !alive.some((b) => b.lane === l));
        const lane = free[Math.floor(rLane * free.length)] ?? 0;
        this.spawnBreaker(lane, BREAKER_Y[Math.floor(rY * BREAKER_Y.length)] ?? 7.6, hp);
      }
    }
    this.breakers.splice(0, this.breakers.length, ...this.breakers.filter((b) => b.alive));
  }

  private spawnRow(y: number): void {
    const recipe = this.level.recipe;
    if (!recipe) return;
    const row = generateRow(this.rowRng, recipe, DIFFICULTY[this.difficulty], this.lastRow);
    this.lastRow = row;
    this.dealt.push(row);
    // A lane held by a breaker stays clear until the block is smashed.
    row.forEach((c, lane) => {
      if (!this.breakers.some((b) => b.alive && b.lane === lane)) this.spawnItem(lane, c, y);
    });
  }

  /** Puts a gate or obstacle in a lane at height y. Returns the item or null when full/empty. */
  spawnItem(lane: number, c: LaneContent, y: number): LaneItem | null {
    if (c.k === 'empty') return null;
    const slot = this.items.findIndex((it) => !it.alive);
    const it = this.items[slot];
    if (!it) return null;
    // Units that passed the slot's previous gate must be able to pass this one.
    const mask = ~(1 << slot);
    const u = this.units;
    for (let i = 0; i < u.n; i++) u.gates[i] = (u.gates[i] ?? 0) & mask;
    it.id = ++this.serial;
    it.alive = true;
    it.lane = lane;
    it.x = laneX(lane);
    it.y = y;
    it.py = y;
    it.c = c;
    it.gate = c.k === 'gate' ? newGate(c.type, c.value) : null;
    it.angle = c.k === 'blade' ? this.rowRng.next() * Math.PI : 0;
    return it;
  }

  spawnBreaker(lane: number, y: number, hp: number): Breaker {
    const b: Breaker = { id: ++this.serial, lane, x: laneX(lane), y, hp, maxHp: hp, alive: true };
    this.breakers.push(b);
    for (const it of this.items) if (it.alive && it.lane === lane && Math.abs(it.y - y) < BREAKER_H * 0.8) it.alive = false;
    this.events.push({ t: 'breakerSpawn', id: b.id, x: b.x, y });
    return b;
  }

  /** Units (either side) running into a breaker chip it by their attack and are used up. */
  private breakerHits(): void {
    if (this.breakers.length === 0) return;
    const u = this.units;
    const hw = BREAKER_W / 2;
    const hh = BREAKER_H / 2;
    for (let i = 0; i < u.n; i++) {
      if (!u.alive(i)) continue;
      const f = u.flags[i] ?? 0;
      if ((f & F_FLY) !== 0) continue;
      const x = u.x[i] ?? 0;
      const y = u.y[i] ?? 0;
      const r = u.radius[i] ?? 0.15;
      for (const b of this.breakers) {
        if (!b.alive || Math.abs(x - b.x) > hw + r || Math.abs(y - b.y) > hh + r) continue;
        const blue = u.side[i] === SIDE_BLUE;
        const atk = Math.max(0.01, u.atk[i] ?? 1);
        let dmg: number;
        if ((f & F_CHAMP) !== 0) {
          // Champions smash on, pushed back until the block gives.
          dmg = Math.min(b.hp, atk);
          u.y[i] = blue ? b.y - hh - r : b.y + hh + r;
        } else {
          const count = u.count[i] ?? 1;
          dmg = Math.min(b.hp, atk * count);
          const used = Math.min(count, Math.max(1, Math.ceil(dmg / atk - 1e-6)));
          if (used >= count) this.killUnit(i);
          else {
            u.count[i] = count - used;
            u.y[i] = blue ? b.y - hh - r : b.y + hh + r;
          }
        }
        b.hp = Math.max(0, b.hp - dmg);
        if (this.gateBudget-- > 0) this.events.push({ t: 'breakerHit', id: b.id, x, y: blue ? b.y - hh : b.y + hh, dmg });
        if (b.hp <= 1e-4) {
          b.alive = false;
          b.hp = 0;
          if (blue) this.stats.gold += b.maxHp * 0.5 * this.mods.goldMul;
          this.events.push({ t: 'breakerBreak', id: b.id, x: b.x, y: b.y, maxHp: b.maxHp });
        }
        break;
      }
    }
  }

  private move(): void {
    const u = this.units;
    const loot = this.phase === 'loot';
    const tw = this.tower;
    const approachY = TOWER_Y - 4.5;
    const pk = this.pickups;
    for (let i = 0; i < u.n; i++) {
      if (!u.alive(i)) continue;
      let x = u.x[i] ?? 0;
      let y = u.y[i] ?? 0;
      const sp = u.speed[i] ?? 0;
      const r = u.radius[i] ?? 0.15;
      if (u.side[i] === SIDE_BLUE) {
        if (loot) {
          // Swarm to the nearest pickup.
          let best = -1;
          let bd = Infinity;
          for (let p = 0; p < pk.n; p++) {
            if (!pk.alive[p]) continue;
            const dx = (pk.tx[p] ?? 0) - x;
            const dy = (pk.ty[p] ?? 0) - y;
            const d = dx * dx + dy * dy;
            if (d < bd) {
              bd = d;
              best = p;
            }
          }
          if (best >= 0) {
            const dx = (pk.tx[best] ?? 0) - x;
            const dy = (pk.ty[best] ?? 0) - y;
            const d = Math.sqrt(bd) || 1;
            const s = Math.max(sp, 3) * 1.4 * DT;
            x += (dx / d) * Math.min(s, d);
            y += (dy / d) * Math.min(s, d);
          } else {
            y += sp * DT;
          }
        } else {
          let vx = u.vx[i] ?? 0;
          y += sp * DT;
          x += vx * DT;
          vx *= 0.95;
          u.vx[i] = vx;
          if (y > approachY) {
            // Close on the tower front.
            const lim = tw.halfW - 0.3;
            const tx = Math.max(tw.x - lim, Math.min(tw.x + lim, x));
            const pull = Math.min(1, (y - approachY) / 3);
            x += (tx - x) * Math.min(1, 2.4 * pull * DT * (sp / 2));
          }
        }
      } else {
        const fr = u.freeze[i] ?? 0;
        let sl = u.slow[i] ?? 0;
        let f = u.flags[i] ?? 0;
        if (fr > 0) {
          u.freeze[i] = Math.max(0, fr - DT);
        } else {
          const mul = sl > 0 ? 1 - CHAMP.auraSlow : 1;
          y -= sp * mul * DT;
        }
        if (sl > 0) sl = Math.max(0, sl - DT);
        u.slow[i] = sl;
        f = fr > 0 || sl > 0 ? f | F_CHILL : f & ~F_CHILL;
        u.flags[i] = f;
      }
      const lim = HALF_W - r;
      u.x[i] = Math.max(-lim, Math.min(lim, x));
      u.y[i] = y;
    }
  }

  // ---- Gates and hazards ----

  private hazards(): void {
    const u = this.units;
    const items = this.items;
    const n = u.n;
    const gateHalf = GATE_W / 2;
    for (let i = 0; i < n; i++) {
      if (u.side[i] !== SIDE_BLUE || !u.alive(i)) continue;
      const f = u.flags[i] ?? 0;
      const champ = (f & F_CHAMP) !== 0;
      const r = u.radius[i] ?? 0.15;
      for (let s = 0; s < MAX_ITEMS; s++) {
        const it = items[s];
        if (!it || !it.alive) continue;
        const x = u.x[i] ?? 0;
        if (Math.abs(x - it.x) > LANE_W / 2 + r) continue;
        const y = u.y[i] ?? 0;
        const c = it.c;
        if (c.k === 'gate') {
          if (champ && (f & F_GATES) === 0) continue;
          // Crossing test relative to the moving gate.
          if (!((u.py[i] ?? 0) - it.py < 0 && y - it.y >= 0)) continue;
          const bit = 1 << s;
          if (((u.gates[i] ?? 0) & bit) !== 0) continue;
          if (Math.abs(x - it.x) > gateHalf + r * 0.5) continue;
          u.gates[i] = (u.gates[i] ?? 0) | bit;
          if (it.gate) this.applyGate(i, it, it.gate);
          if (!u.alive(i)) break;
        } else if (c.k === 'wall') {
          // A wedge, tip at the bottom: forks the stream to both sides of the lane.
          if ((f & F_FLY) !== 0 || y < it.y - r || y > it.y + WALL_LEN + r) continue;
          const along = Math.max(0, Math.min(1, (y - it.y) / (WALL_LEN * 0.35)));
          const half = 0.32 * along + r;
          const dx = x - it.x;
          if (Math.abs(dx) >= half) continue;
          const dir = dx > 0 || (dx === 0 && (i & 1) === 1) ? 1 : -1;
          u.x[i] = it.x + dir * half;
          u.vx[i] = dir * 0.9;
        } else if (c.k === 'field') {
          if (champ || (f & (F_FLY | F_MINI)) !== 0) continue;
          if (Math.abs(x - it.x) > gateHalf || Math.abs(y - it.y) > FIELD_H / 2) continue;
          u.flags[i] = (u.flags[i] ?? 0) | F_MINI;
          u.maxHp[i] = (u.maxHp[i] ?? 1) * 0.5;
          u.hp[i] = (u.hp[i] ?? 1) * 0.5;
          u.atk[i] = (u.atk[i] ?? 1) * 0.5;
          u.radius[i] = r * 0.65;
          u.size[i] = (u.size[i] ?? 1) * 0.6;
          if (this.gateBudget-- > 0) this.events.push({ t: 'shrink', x, y });
        } else if (c.k === 'blade') {
          if (champ || (f & F_GIANT) !== 0) continue;
          const ex = Math.cos(it.angle) * BLADE_LEN;
          const ey = Math.sin(it.angle) * BLADE_LEN;
          const qx = x - it.x;
          const qy = y - it.y;
          const t = Math.max(-1, Math.min(1, (qx * ex + qy * ey) / (BLADE_LEN * BLADE_LEN)));
          const dx = qx - ex * t;
          const dy = qy - ey * t;
          if (dx * dx + dy * dy > (r + BLADE_REACH) * (r + BLADE_REACH)) continue;
          if (this.clashBudget-- > 0) this.events.push({ t: 'pop', x, y });
          this.killUnit(i);
          break;
        }
      }
    }
  }

  private applyGate(i: number, it: LaneItem, gr: GateRuntime): void {
    const u = this.units;
    const f = u.flags[i] ?? 0;
    const was = gr.active;
    const res = passGate(gr, u.count[i] ?? 0, (f & F_IGNORE) !== 0 && gr.type === 'sub');
    if (res.usedIgnore) u.flags[i] = f & ~F_IGNORE;
    if (was && this.gateBudget-- > 0) {
      this.events.push({ t: 'gate', item: it.id, type: gr.type, value: gr.value, x: u.x[i] ?? 0, y: it.y, good: gr.type === 'mul' || gr.type === 'add' });
    }
    if (res.pass <= 0) {
      this.killUnit(i);
      return;
    }
    if (res.pass !== u.count[i]) {
      u.count[i] = res.pass;
      u.hp[i] = Math.min(u.hp[i] ?? 0, u.maxHp[i] ?? 0);
    }
    if (res.extra > 0) this.addClones(i, res.extra);
  }

  /** Adds `extra` copies of unit i: separate entities while under the soft cap, else stacked. */
  private addClones(i: number, extra: number): void {
    const u = this.units;
    const champ = ((u.flags[i] ?? 0) & F_CHAMP) !== 0;
    if (champ) {
      // Echo Prime splits into full copies, up to a cap.
      let copies = 0;
      for (let k = 0; k < u.n; k++) if (u.alive(k) && u.kind[k] === KIND.echo && u.side[k] === SIDE_BLUE) copies++;
      const room = Math.min(extra, CHAMP.echoMaxCopies - copies);
      for (let k = 0; k < room; k++) {
        const j = this.cloneOf(i);
        if (j < 0) break;
        u.count[j] = 1;
        u.hp[j] = u.maxHp[j] ?? 0;
      }
      return;
    }
    const room = SOFT_CAP - this.blueEntities;
    const k = Math.min(extra, Math.max(0, room), MAX_CLONES_PER_GATE);
    if (k <= 0) {
      u.count[i] = (u.count[i] ?? 0) + extra;
      return;
    }
    const per = Math.floor(extra / k);
    const rem = extra - per * k;
    for (let c = 0; c < k; c++) {
      const j = this.cloneOf(i);
      if (j < 0) {
        u.count[i] = (u.count[i] ?? 0) + per * (k - c) + Math.max(0, rem - c);
        return;
      }
      u.count[j] = per + (c < rem ? 1 : 0);
      u.hp[j] = u.maxHp[j] ?? 0;
    }
  }

  private cloneOf(i: number): number {
    const u = this.units;
    if (u.n >= MAX_UNITS) return -1;
    const j = u.n++;
    u.copy(i, j);
    const spread = 0.45 + (u.radius[i] ?? 0.15);
    const lim = HALF_W - (u.radius[i] ?? 0.15);
    u.x[j] = Math.max(-lim, Math.min(lim, (u.x[i] ?? 0) + this.rng.range(-spread, spread)));
    u.y[j] = (u.y[i] ?? 0) - this.rng.range(0, 0.35);
    u.px[j] = u.x[j] ?? 0;
    u.py[j] = u.y[j] ?? 0;
    u.vx[j] = this.rng.range(-0.6, 0.6);
    u.seed[j] = this.rng.next() * 6.283;
    this.blueEntities++;
    return j;
  }

  private killUnit(i: number): void {
    const u = this.units;
    if (!u.alive(i)) return;
    u.kill(i);
    if (u.side[i] === SIDE_BLUE) this.blueEntities--;
    else this.redEntities--;
  }

  /** Applies damage; returns true (and books the death) if it died. */
  private hurt(i: number, d: number): boolean {
    const u = this.units;
    if (!u.alive(i)) return false;
    if (u.damage(i, d)) {
      u.flags[i] = (u.flags[i] ?? 0) | F_DEAD;
      if (u.side[i] === SIDE_BLUE) this.blueEntities--;
      else this.redEntities--;
      return true;
    }
    return false;
  }

  // ---- Champions ----

  private champions(): void {
    const u = this.units;
    const n = u.n;
    for (let i = 0; i < n; i++) {
      if (!u.alive(i) || u.side[i] !== SIDE_BLUE || ((u.flags[i] ?? 0) & F_CHAMP) === 0) continue;
      const kind = u.kind[i];
      const x = u.x[i] ?? 0;
      const y = u.y[i] ?? 0;
      if (kind === KIND.frostmane) {
        const r2 = CHAMP.auraRadius * CHAMP.auraRadius;
        for (let j = 0; j < u.n; j++) {
          if (u.side[j] !== SIDE_RED || !u.alive(j)) continue;
          const dx = (u.x[j] ?? 0) - x;
          const dy = (u.y[j] ?? 0) - y;
          if (dx * dx + dy * dy > r2) continue;
          u.slow[j] = Math.max(u.slow[j] ?? 0, 0.25);
          u.flags[j] = (u.flags[j] ?? 0) | F_CHILL;
        }
        continue;
      }
      if (this.phase !== 'battle') continue;
      let cd = (u.abil[i] ?? 0) - DT;
      if (kind === KIND.zaplynx && cd <= 0) {
        cd = CHAMP.zapEvery;
        this.zap(x, y);
      } else if (kind === KIND.echo && cd <= 0) {
        cd = 1 / CHAMP.shedPerSec;
        const j = this.spawnMob(SIDE_BLUE, this.loadout.mob, x + this.rng.range(-0.3, 0.3), y - 0.2, this.mods.mobTier);
        if (j >= 0) {
          u.gates[j] = u.gates[i] ?? 0;
          u.vx[j] = this.rng.range(-0.8, 0.8);
        }
      }
      u.abil[i] = cd;
    }
  }

  private zap(x: number, y: number): void {
    const u = this.units;
    const pts: number[] = [x, y];
    const hit = new Set<number>();
    let cx = x;
    let cy = y;
    let range: number = CHAMP.zapRange;
    const dmg = CHAMP.zapDamage * this.mods.champMul;
    for (let k = 0; k < CHAMP.zapChain; k++) {
      let best = -1;
      let bd = range * range;
      for (let j = 0; j < u.n; j++) {
        if (u.side[j] !== SIDE_RED || !u.alive(j) || hit.has(j)) continue;
        const dx = (u.x[j] ?? 0) - cx;
        const dy = (u.y[j] ?? 0) - cy;
        const d = dx * dx + dy * dy;
        if (d < bd) {
          bd = d;
          best = j;
        }
      }
      if (best < 0) break;
      hit.add(best);
      cx = u.x[best] ?? 0;
      cy = u.y[best] ?? 0;
      pts.push(cx, cy);
      this.ult += Math.min(dmg, u.total(best));
      this.hurt(best, dmg);
      range = CHAMP.zapHop;
    }
    if (pts.length > 2) this.events.push({ t: 'zap', pts });
  }

  private updateUlt(): void {
    const u = this.units;
    if (this.whiteout > 0) {
      this.whiteout -= DT;
      if (this.whiteout <= 0) {
        this.whiteout = 0;
        // Shatter half of the frozen reds.
        for (let j = 0; j < u.n; j++) {
          if (u.side[j] !== SIDE_RED || !u.alive(j) || (u.freeze[j] ?? 0) <= 0) continue;
          u.freeze[j] = 0;
          if (this.rng.next() < 0.5) {
            if (this.clashBudget-- > 0) this.events.push({ t: 'shatter', x: u.x[j] ?? 0, y: u.y[j] ?? 0 });
            this.killUnit(j);
          }
        }
      }
    }
    const kind = this.loadout.champion;
    if (!kind || !this.mods.ultUnlocked || this.ult < this.ultMax) return;
    this.ult = 0;
    this.fireUlt(kind);
  }

  fireUlt(kind: ChampionId): void {
    const u = this.units;
    this.events.push({ t: 'ult', kind });
    switch (kind) {
      case 'gus':
        for (let j = 0; j < u.n; j++) {
          if (u.side[j] !== SIDE_RED || !u.alive(j)) continue;
          if (this.clashBudget-- > 0) this.events.push({ t: 'clash', x: u.x[j] ?? 0, y: u.y[j] ?? 0, big: true });
          this.killUnit(j);
        }
        break;
      case 'zaplynx': {
        const dmg = CHAMP.stormDamage * this.mods.champMul;
        const pts: number[] = [];
        for (let j = 0; j < u.n; j++) {
          if (u.side[j] !== SIDE_RED || !u.alive(j)) continue;
          if (pts.length < 80) pts.push(u.x[j] ?? 0, u.y[j] ?? 0);
          this.hurt(j, dmg);
        }
        this.tower.stun = Math.max(this.tower.stun, CHAMP.stormStun);
        if (pts.length) this.events.push({ t: 'zap', pts: [this.tower.x, TOWER_Y + 2, ...pts.slice(0, 2)] });
        break;
      }
      case 'frostmane':
        for (let j = 0; j < u.n; j++) {
          if (u.side[j] !== SIDE_RED || !u.alive(j)) continue;
          u.freeze[j] = CHAMP.whiteoutTime + 0.1;
          u.flags[j] = (u.flags[j] ?? 0) | F_CHILL;
        }
        this.whiteout = CHAMP.whiteoutTime;
        break;
      case 'echo': {
        const n = u.n;
        for (let j = 0; j < n; j++) {
          if (u.side[j] !== SIDE_BLUE || !u.alive(j) || ((u.flags[j] ?? 0) & F_CHAMP) !== 0) continue;
          this.addClones(j, u.count[j] ?? 1);
        }
        break;
      }
    }
  }

  // ---- Combat ----

  private clash(x: number, y: number, big: boolean): void {
    if (this.clashBudget-- > 0) this.events.push({ t: 'clash', x, y, big });
  }

  private combat(): void {
    const u = this.units;
    const g = this.redGrid;
    g.build(u, SIDE_RED);
    const cols = g.cols;
    for (let i = 0; i < u.n; i++) {
      if (u.side[i] !== SIDE_BLUE || !u.alive(i)) continue;
      const bx = u.x[i] ?? 0;
      const by = u.y[i] ?? 0;
      const br = u.radius[i] ?? 0.15;
      const champ = ((u.flags[i] ?? 0) & F_CHAMP) !== 0;
      const knock = ((u.flags[i] ?? 0) & F_KNOCK) !== 0;
      const gx = g.cx(bx);
      const gy = g.cy(by);
      let dead = false;
      for (let cy = gy - 1; cy <= gy + 1 && !dead; cy++) {
        if (cy < 0 || cy >= g.rows) continue;
        for (let cx = gx - 1; cx <= gx + 1 && !dead; cx++) {
          if (cx < 0 || cx >= cols) continue;
          const c = cy * cols + cx;
          const end = g.start[c + 1] ?? 0;
          for (let s = g.start[c] ?? 0; s < end; s++) {
            const j = g.items[s] ?? 0;
            if (!u.alive(j)) continue;
            const rx = u.x[j] ?? 0;
            const ry = u.y[j] ?? 0;
            const dx = rx - bx;
            const dy = ry - by;
            const rr = br + (u.radius[j] ?? 0.15);
            if (dx * dx + dy * dy > rr * rr) continue;
            const chilled = ((u.flags[j] ?? 0) & F_CHILL) !== 0;
            if (chilled) {
              // Frozen reds shatter in one hit.
              if (this.clashBudget-- > 0) this.events.push({ t: 'shatter', x: rx, y: ry });
              if (champ) this.ult += u.total(j);
              this.killUnit(j);
              continue;
            }
            const d = Math.min(u.total(i), u.total(j));
            if (champ) this.ult += d;
            const redDied = this.hurt(j, d);
            dead = this.hurt(i, d);
            this.clash((bx + rx) / 2, (by + ry) / 2, champ || d >= 3);
            if (redDied && knock) this.knockback(rx, ry);
            if (dead) break;
          }
        }
      }
    }
  }

  private knockback(x: number, y: number): void {
    const u = this.units;
    for (let j = 0; j < u.n; j++) {
      if (u.side[j] !== SIDE_RED || !u.alive(j)) continue;
      const dx = (u.x[j] ?? 0) - x;
      const dy = (u.y[j] ?? 0) - y;
      if (dx * dx + dy * dy > 1.44) continue;
      u.y[j] = Math.min(TOWER_Y - 0.6, (u.y[j] ?? 0) + 0.6);
    }
  }

  // ---- Tower ----

  private towerHits(): void {
    const u = this.units;
    const tw = this.tower;
    tw.calm += DT;
    if (tw.maxShield > 0 && tw.calm > SHIELD_CALM && tw.shield < tw.maxShield) {
      tw.shield = Math.min(tw.maxShield, tw.shield + tw.maxShield * SHIELD_REGEN * DT);
    }
    for (let i = 0; i < u.n; i++) {
      if (u.side[i] !== SIDE_BLUE || !u.alive(i)) continue;
      const y = u.y[i] ?? 0;
      if (y < TOWER_Y - TOWER_REACH) continue;
      const x = u.x[i] ?? 0;
      if (Math.abs(x - tw.x) > tw.halfW + 0.6 && y < TOWER_Y + 0.5) continue;
      let dmg = (u.atk[i] ?? 0) * (u.count[i] ?? 0);
      this.stats.towerDamage += dmg;
      this.killUnit(i);
      let hitShield = false;
      if (tw.shield > 0) {
        hitShield = true;
        tw.calm = 0;
        const s = Math.min(tw.shield, dmg);
        tw.shield -= s;
        dmg -= s;
        if (tw.shield <= 0) {
          tw.shield = 0;
          this.events.push({ t: 'shieldBreak' });
        }
      }
      tw.hp = Math.max(0, tw.hp - dmg);
      if (this.gateBudget-- > 0) this.events.push({ t: 'towerHit', x, dmg: (u.atk[i] ?? 0) * (u.count[i] ?? 0), shield: hitShield });
      if (tw.hp <= 0) {
        this.win();
        return;
      }
    }
  }

  private win(): void {
    const u = this.units;
    this.phase = 'loot';
    this.stats.endTime = this.time;
    this.lootLeft = LOOT_TIME;
    this.events.push({ t: 'win', x: this.tower.x, y: TOWER_Y });
    for (let j = 0; j < u.n; j++) {
      if (u.side[j] !== SIDE_RED || !u.alive(j)) continue;
      if (this.clashBudget-- > 0) this.events.push({ t: 'clash', x: u.x[j] ?? 0, y: u.y[j] ?? 0, big: false });
      this.killUnit(j);
    }
    this.spawnLoot();
  }

  private spawnLoot(): void {
    const pk = this.pickups;
    const d = DIFFICULTY[this.difficulty];
    const gold = this.level.loot.gold * d.lootMul * this.mods.goldMul;
    const bricks = this.level.loot.bricks * d.lootMul;
    const coins = Math.min(90, Math.max(10, Math.round(gold / 5)));
    const bricksN = Math.min(MAX_PICKUPS - coins, Math.max(4, Math.round(bricks)));
    pk.n = 0;
    const add = (brick: boolean, value: number): void => {
      const p = pk.n++;
      const a = this.rng.range(0, Math.PI * 2);
      const r = Math.sqrt(this.rng.next());
      pk.sx[p] = this.tower.x + this.rng.range(-0.6, 0.6);
      pk.sy[p] = TOWER_Y + this.rng.range(-0.3, 0.3);
      pk.tx[p] = Math.max(-HALF_W + 0.4, Math.min(HALF_W - 0.4, Math.cos(a) * r * 4.2));
      pk.ty[p] = Math.min(TOWER_Y - 0.4, 12 + Math.sin(a) * r * 4.2);
      pk.x[p] = pk.sx[p] ?? 0;
      pk.y[p] = pk.sy[p] ?? 0;
      pk.value[p] = value;
      pk.brick[p] = brick ? 1 : 0;
      pk.alive[p] = 1;
    };
    for (let k = 0; k < coins; k++) add(false, gold / coins);
    for (let k = 0; k < bricksN; k++) add(true, bricks / bricksN);
  }

  private collectLoot(): void {
    const pk = this.pickups;
    const u = this.units;
    const flyT = LOOT_TIME - this.lootLeft;
    const f = Math.min(1, flyT / PICKUP_FLY);
    const e = 1 - (1 - f) * (1 - f);
    let left = 0;
    for (let p = 0; p < pk.n; p++) {
      if (!pk.alive[p]) continue;
      pk.x[p] = (pk.sx[p] ?? 0) + ((pk.tx[p] ?? 0) - (pk.sx[p] ?? 0)) * e;
      pk.y[p] = (pk.sy[p] ?? 0) + ((pk.ty[p] ?? 0) - (pk.sy[p] ?? 0)) * e;
      left++;
    }
    if (f >= 1) {
      for (let i = 0; i < u.n; i++) {
        if (u.side[i] !== SIDE_BLUE || !u.alive(i)) continue;
        const x = u.x[i] ?? 0;
        const y = u.y[i] ?? 0;
        const reach = 0.42 + (u.radius[i] ?? 0.15);
        for (let p = 0; p < pk.n; p++) {
          if (!pk.alive[p]) continue;
          const dx = (pk.x[p] ?? 0) - x;
          const dy = (pk.y[p] ?? 0) - y;
          if (dx * dx + dy * dy > reach * reach) continue;
          pk.alive[p] = 0;
          left--;
          const brick = pk.brick[p] === 1;
          if (brick) this.stats.bricks += pk.value[p] ?? 0;
          else this.stats.gold += pk.value[p] ?? 0;
          this.events.push({ t: 'coin', x: pk.x[p] ?? 0, y: pk.y[p] ?? 0, brick });
        }
      }
    }
    this.lootLeft -= DT;
    if (this.lootLeft <= 0 || left <= 0) this.phase = 'won';
  }

  // ---- Reds ----

  private redsAdvance(): void {
    const u = this.units;
    for (let j = 0; j < u.n; j++) {
      if (u.side[j] !== SIDE_RED || !u.alive(j)) continue;
      const y = u.y[j] ?? 0;
      const py = u.py[j] ?? 0;
      if (py >= DANGER_Y && y < DANGER_Y) {
        this.stats.dangerEntries += u.count[j] ?? 1;
        this.events.push({ t: 'danger', x: u.x[j] ?? 0 });
      }
      if (y <= CANNON_Y - 0.1) {
        this.phase = 'lost';
        this.stats.endTime = this.time;
        this.events.push({ t: 'lose', x: u.x[j] ?? 0 });
        return;
      }
    }
  }

  // ---- Bookkeeping ----

  private census(): void {
    const u = this.units;
    let blue = 0;
    let red = 0;
    let crowd = 0;
    let sx = 0;
    let sy = 0;
    let lead = -Infinity;
    for (let i = 0; i < u.n; i++) {
      if (u.side[i] === SIDE_BLUE) {
        blue++;
        const c = u.count[i] ?? 0;
        crowd += c;
        sx += (u.x[i] ?? 0) * c;
        sy += (u.y[i] ?? 0) * c;
        lead = Math.max(lead, u.y[i] ?? 0);
      } else red++;
    }
    this.blueEntities = blue;
    this.redEntities = red;
    this.crowd = crowd;
    if (crowd > 0) {
      this.crowdX = sx / crowd;
      this.crowdY = Math.min(lead, sy / crowd + 1.2);
    }
  }
}
