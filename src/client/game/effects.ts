import type { Battle, BattleEvent } from '../../sim/battle';
import { CANNON_Y, type ChampionId, FLAME, LAUNCHERS, TOWER_Y } from '../../sim/config';
import { BREAKER_H } from '../../sim/lanes';
import { SIDE_RED } from '../../sim/units';
import type { Arena } from '../render/arena';
import type { Fx } from '../render/fx';
import { GATE_COLOR } from '../render/lanes-view';
import { COLORS } from '../render/look';
import type { Stage } from '../render/stage';

/*
 * Turns simulation events into particles, rings, debris, flashes and camera shake.
 * Shared by real battles and the attract-mode battle behind the menus.
 */

const ULT_COLOR: Record<ChampionId, number> = { gus: 0xffa64d, zaplynx: COLORS.yellow, frostmane: COLORS.ice, echo: 0xc28bff };
const MUZZLE_Y = CANNON_Y + 0.95;
const MUZZLE_H = 0.62;

export class Effects {
  /** Throttles for effects that big crowds would otherwise spam (seconds until allowed). */
  private towerRing = 0;
  private gateRing = new Map<number, number>();
  private flameT = 0;
  private sparkleT = 0;

  constructor(
    private readonly fx: Fx,
    private readonly arena: Arena,
    private readonly stage: Stage,
  ) {}

  shake(amount: number): void {
    this.stage.shake = Math.max(this.stage.shake, amount);
  }

  /** Per-frame effects that aren't tied to an event (flame cone, loot sparkle). */
  frame(b: Battle, dt: number, cannonX: number): void {
    const fx = this.fx;
    this.towerRing = Math.max(0, this.towerRing - dt);
    for (const [k, v] of this.gateRing) {
      if (v - dt <= 0) this.gateRing.delete(k);
      else this.gateRing.set(k, v - dt);
    }
    if (b.firing && LAUNCHERS[b.loadout.launcher].flame && b.phase === 'battle') {
      // Dragon's Breath: a continuous cone matching the sim's burn area.
      this.flameT += dt;
      while (this.flameT > 1 / 60) {
        this.flameT -= 1 / 60;
        const sp = FLAME.range * 2.1;
        fx.cone(cannonX, MUZZLE_Y - 0.1, MUZZLE_H, 0, FLAME.halfAngle * 0.85, 4, 0xff6a1a, sp, 0.42, 0.34, 0.3, 1.5);
        fx.cone(cannonX, MUZZLE_Y - 0.1, MUZZLE_H, 0, FLAME.halfAngle * 0.45, 2, 0xffe14a, sp * 0.9, 0.3, 0.26, 0, 1);
        if (Math.random() < 0.18) fx.puff(cannonX + (Math.random() - 0.5), CANNON_Y + 2.2 + Math.random(), 0.8, 1, 0x2a1830, 0.35, 0.7, 0.9, 0.6);
      }
    }
    if (b.phase === 'loot') {
      this.sparkleT += dt;
      const pk = b.pickups;
      while (this.sparkleT > 0.03) {
        this.sparkleT -= 0.03;
        const p = Math.floor(Math.random() * pk.n);
        if (!pk.alive[p]) continue;
        const brick = pk.brick[p] === 1;
        fx.burst(pk.x[p] ?? 0, pk.y[p] ?? 0, 0.4, 1, brick ? 0x8fd4ff : 0xfff2a0, { speed: 0.6, life: 0.45, size: 0.12, gravity: 1.5, up: 1 });
      }
    }
  }

  handle(b: Battle, events: readonly BattleEvent[]): void {
    const fx = this.fx;
    const arena = this.arena;
    for (const e of events) {
      switch (e.t) {
        case 'fire':
          arena.onFire();
          this.muzzle(b, e.x);
          break;
        case 'gate': {
          arena.onGate(e.item);
          const col = GATE_COLOR[e.type];
          if (e.type === 'mul') {
            fx.burst(e.x, e.y, 0.7, 5 + e.value, col, { speed: 3.2, life: 0.4, size: 0.16, gravity: -3, streaks: 0.4 });
            fx.burst(e.x, e.y, 0.7, 2, 0xffffff, { speed: 1.4, life: 0.25, size: 0.3, gravity: 0 });
          } else if (e.type === 'add') {
            fx.burst(e.x, e.y, 0.6, 4, col, { speed: 2, life: 0.45, size: 0.15, gravity: 1, up: 1 });
          } else if (e.type === 'sub') {
            fx.puff(e.x, e.y, 0.4, 1, 0x7a1430, 0.45, 0.55, 0.6, 0.6);
            fx.burst(e.x, e.y, 0.5, 4, col, { speed: 1.6, life: 0.35, size: 0.14, gravity: -2 });
          } else {
            fx.burst(e.x, e.y, 0.5, 3, col, { speed: 2.2, life: 0.3, size: 0.13, up: 0.3, streaks: 0.5 });
          }
          if (!this.gateRing.has(e.item)) {
            this.gateRing.set(e.item, 0.35);
            fx.ring(e.x, e.y, col, e.type === 'mul' ? 1.3 : 0.9, 0.35, e.type === 'mul' ? 2.6 : 1.6);
          }
          break;
        }
        case 'breakerSpawn':
          fx.ring(e.x, e.y, 0xffb21f, 1.8, 0.5, 2.4);
          fx.burst(e.x, e.y, 0.1, 18, 0xffc94a, { speed: 3.5, life: 0.45, size: 0.15, up: 0.25 });
          this.shake(0.12);
          break;
        case 'breakerHit':
          arena.lanes.onBreakerHit(e.id);
          fx.burst(e.x, e.y, 0.5, Math.min(8, 2 + e.dmg), 0xffc94a, { speed: 3.2, life: 0.35, size: 0.13, streaks: 0.5 });
          if (Math.random() < 0.35) fx.chunks(e.x, e.y + 0.1, 0.6, 1, 0xff9a1f, 2.8, 0.1);
          break;
        case 'breakerBreak':
          fx.chunks(e.x, e.y, 0.5, Math.min(36, 16 + e.maxHp / 4), 0xff9a1f, 5.5, 0.2);
          fx.chunks(e.x, e.y, 0.5, 10, 0xffe600, 4.5, 0.14);
          fx.burst(e.x, e.y, 0.6, 70, 0xffd25a, { speed: 7, life: 0.7, size: 0.22, streaks: 0.35 });
          fx.burst(e.x, e.y, 0.6, 20, 0xffffff, { speed: 4, life: 0.35, size: 0.3, gravity: 0, up: -1 });
          fx.puff(e.x, e.y - BREAKER_H / 2, 0.4, 6, 0x3a2a40, 0.45, 1.0, 1.0, 1.2);
          fx.ring(e.x, e.y, 0xffb21f, 3, 0.55, 3);
          this.shake(0.3);
          break;
        case 'clash': {
          const n = e.big ? 10 : 3;
          fx.burst(e.x, e.y, 0.35, n, COLORS.blue, { speed: e.big ? 5 : 3.2, life: 0.32, size: 0.15, streaks: 0.5 });
          fx.burst(e.x, e.y, 0.35, n, COLORS.red, { speed: e.big ? 5 : 3.2, life: 0.32, size: 0.15, streaks: 0.5 });
          if (e.big) {
            fx.burst(e.x, e.y, 0.35, 3, 0xffffff, { speed: 1.5, life: 0.2, size: 0.32, gravity: 0 });
            this.shake(0.06);
          }
          break;
        }
        case 'pop':
          fx.burst(e.x, e.y, 0.4, 10, 0xffffff, { speed: 4, life: 0.3, size: 0.12, streaks: 0.6, up: 0.4 });
          fx.burst(e.x, e.y, 0.4, 4, COLORS.blue, { speed: 2, life: 0.4, size: 0.16 });
          break;
        case 'shrink':
          fx.burst(e.x, e.y, 0.3, 3, 0xb05cff, { speed: 1.2, life: 0.35, size: 0.14, gravity: 0 });
          break;
        case 'towerHit': {
          arena.onTowerHit(e.shield);
          const col = e.shield ? 0x9b6bff : COLORS.magenta;
          fx.burst(e.x, TOWER_Y - 0.5, 0.9, Math.min(16, 3 + e.dmg), col, { speed: 4.5, life: 0.45, size: 0.18, streaks: 0.45 });
          if (this.towerRing <= 0) {
            this.towerRing = 0.18;
            fx.ring(e.x, TOWER_Y - 0.4, col, 1.2 + Math.min(2, e.dmg * 0.1), 0.4, 2.4);
          }
          this.shake(Math.min(0.16, 0.025 + e.dmg * 0.008));
          break;
        }
        case 'shieldBreak':
          fx.ring(0, TOWER_Y + 0.9, 0x9b6bff, 4.5, 0.7, 3);
          fx.burst(0, TOWER_Y, 2, 70, 0x9b6bff, { speed: 7, life: 0.8, size: 0.24, streaks: 0.4 });
          this.shake(0.35);
          break;
        case 'spawn':
          fx.burst(e.x, e.y, 0.4, 10, COLORS.red, { speed: 2.5, life: 0.45, size: 0.18, gravity: -4 });
          fx.ring(e.x, e.y, COLORS.red, 1, 0.4, 1.8);
          break;
        case 'champion':
          fx.ring(e.x, CANNON_Y + 0.4, COLORS.yellow, 3.2, 0.6, 3);
          fx.ring(e.x, CANNON_Y + 0.4, 0xffffff, 1.8, 0.4, 2.5);
          fx.burst(e.x, CANNON_Y + 0.5, 0.5, 50, COLORS.yellow, { speed: 6.5, life: 0.65, size: 0.24, streaks: 0.4 });
          fx.cone(e.x, MUZZLE_Y, MUZZLE_H, 0, 0.35, 30, 0xfff2a0, 9, 0.4, 0.3, 0.6);
          fx.puff(e.x, CANNON_Y + 0.6, 0.5, 6, 0x40305a, 0.45, 1, 1, 1.4);
          this.shake(0.28);
          break;
        case 'ult':
          this.ult(b, e.kind);
          break;
        case 'zap':
          fx.bolt(e.pts, COLORS.yellow);
          for (let k = 2; k + 1 < e.pts.length; k += 2) {
            fx.burst(e.pts[k] ?? 0, e.pts[k + 1] ?? 0, 0.4, 5, COLORS.yellow, { speed: 3, life: 0.3, size: 0.14, streaks: 0.6 });
          }
          break;
        case 'shatter':
          fx.burst(e.x, e.y, 0.4, 8, COLORS.ice, { speed: 3.2, life: 0.45, size: 0.15, streaks: 0.4 });
          fx.chunks(e.x, e.y, 0.3, 2, COLORS.ice, 3, 0.08);
          break;
        case 'coin':
          fx.burst(e.x, e.y, 0.4, 6, e.brick ? COLORS.blue : COLORS.gold, { speed: 2.6, life: 0.45, size: 0.16, gravity: -3, streaks: 0.3 });
          fx.burst(e.x, e.y, 0.5, 1, 0xffffff, { speed: 0.3, life: 0.25, size: 0.36, gravity: 0 });
          break;
        case 'win':
          arena.onWin();
          fx.ring(e.x, e.y + 0.9, COLORS.magenta, 7, 1.0, 3);
          fx.ring(e.x, e.y + 0.9, COLORS.yellow, 5, 0.8, 3);
          fx.burst(e.x, e.y + 0.9, 2, 150, COLORS.magenta, { speed: 9, life: 1.1, size: 0.3, streaks: 0.3 });
          fx.burst(e.x, e.y + 0.9, 2, 90, COLORS.gold, { speed: 8, life: 1.2, size: 0.26 });
          fx.burst(e.x, e.y + 0.9, 2, 50, COLORS.cyan, { speed: 7, life: 1.0, size: 0.22, streaks: 0.5 });
          fx.chunks(e.x, e.y + 0.9, 1.5, 40, 0x5a2a6a, 7, 0.3);
          fx.puff(e.x, e.y + 0.9, 1, 14, 0x2a1838, 0.55, 1.6, 1.6, 2);
          this.shake(0.9);
          break;
        case 'lose':
          fx.burst(e.x, CANNON_Y, 0.5, 90, COLORS.red, { speed: 7, life: 1.0, size: 0.28, streaks: 0.4 });
          fx.ring(e.x, CANNON_Y, COLORS.red, 4, 0.8, 3);
          fx.puff(e.x, CANNON_Y + 0.3, 0.4, 8, 0x3a1020, 0.5, 1.2, 1.2, 1.5);
          this.shake(0.8);
          break;
        case 'danger':
          break;
      }
    }
  }

  /** A distinct muzzle effect per launcher. */
  private muzzle(b: Battle, x: number): void {
    const fx = this.fx;
    const L = LAUNCHERS[b.loadout.launcher];
    switch (L.id) {
      case 'popgun':
        fx.cone(x, MUZZLE_Y, MUZZLE_H, 0, 0.5, 4, COLORS.cyan, 2.4, 0.18, 0.18);
        fx.burst(x, MUZZLE_Y, MUZZLE_H, 1, 0xffffff, { speed: 0.2, life: 0.08, size: 0.32, gravity: 0 });
        break;
      case 'rattler':
        // Rapid tracer sparks.
        fx.cone(x, MUZZLE_Y, MUZZLE_H, (Math.random() - 0.5) * 0.25, 0.18, 3, 0xfff07a, 11, 0.16, 0.12, 0.9);
        fx.cone(x, MUZZLE_Y, MUZZLE_H, 0, 0.9, 2, 0xffb03a, 2.5, 0.12, 0.1, 0.5);
        break;
      case 'trident':
        // Three-way fan flash.
        for (const a of [-0.32, 0, 0.32]) fx.cone(x, MUZZLE_Y, MUZZLE_H, a, 0.06, 5, 0x7af8ff, 8, 0.2, 0.16, 0.7);
        fx.burst(x, MUZZLE_Y, MUZZLE_H, 2, 0xffffff, { speed: 0.4, life: 0.1, size: 0.42, gravity: 0 });
        fx.ring(x, MUZZLE_Y - 0.2, COLORS.cyan, 0.7, 0.2, 2);
        break;
      case 'bertha':
        // Big shockwave, smoke and a kick of dust.
        fx.ring(x, CANNON_Y + 0.5, 0xffffff, 2.6, 0.45, 2.6);
        fx.ring(x, CANNON_Y + 0.5, COLORS.cyan, 3.8, 0.7, 2);
        fx.cone(x, MUZZLE_Y, MUZZLE_H, 0, 0.5, 26, 0xffd27a, 7, 0.3, 0.3, 0.5);
        fx.puff(x, MUZZLE_Y, MUZZLE_H, 7, 0x3a3250, 0.55, 1.1, 1.3, 1.6);
        fx.burst(x, CANNON_Y, 0.05, 14, 0x9a8ab8, { speed: 3, life: 0.5, size: 0.14, up: 0.15 });
        this.shake(0.22);
        break;
      case 'dragon':
        // The flame cone runs every frame (see frame()); add an ember pop per shot.
        fx.burst(x, MUZZLE_Y, MUZZLE_H, 3, 0xffa030, { speed: 2.5, life: 0.4, size: 0.14, gravity: 2 });
        break;
    }
  }

  private ult(b: Battle, kind: ChampionId): void {
    const fx = this.fx;
    const col = ULT_COLOR[kind];
    this.shake(0.7);
    fx.ring(0, 8, col, 10, 1.0, 3);
    fx.ring(0, 8, 0xffffff, 6, 0.6, 2);
    const u = b.units;
    let shown = 0;
    if (kind === 'gus') {
      for (let k = 0; k < 10; k++) {
        const x = -4 + k * 0.9;
        const y = 4 + (k % 4) * 2.6;
        fx.chunks(x, y, 3.5, 6, 0x8a6a4a, 3, 0.35);
        fx.burst(x, y, 2.5, 16, 0xffa64d, { speed: 5, life: 0.9, size: 0.28 });
        fx.puff(x, y, 0.5, 3, 0x4a3828, 0.5, 1.4, 1.4, 1.5);
      }
    }
    for (let i = 0; i < u.n && shown < 18; i++) {
      if (kind === 'echo' ? u.side[i] === SIDE_RED : u.side[i] !== SIDE_RED) continue;
      const x = u.x[i] ?? 0;
      const y = u.y[i] ?? 0;
      shown++;
      if (kind === 'zaplynx') {
        fx.bolt([x + (Math.random() - 0.5) * 2, y + 4, x, y], COLORS.yellow, 0.3);
        fx.burst(x, y, 0.3, 6, COLORS.yellow, { speed: 3, life: 0.35, size: 0.14, streaks: 0.6 });
      } else if (kind === 'frostmane') {
        fx.burst(x, y, 0.5, 8, COLORS.ice, { speed: 2, life: 0.9, size: 0.2, gravity: -1 });
      } else if (kind === 'echo') {
        fx.burst(x, y, 0.5, 6, 0xc28bff, { speed: 2, life: 0.6, size: 0.2, gravity: -1, streaks: 0.4 });
      }
    }
  }
}
