import { autoplayInput } from '../../sim/autoplay';
import { Battle, type BattleEvent, type BattleSetup } from '../../sim/battle';
import { CANNON_Y, CHAMPIONS, DT, LAUNCHERS, TOWER_Y } from '../../sim/config';
import { SIDE_RED } from '../../sim/units';
import type { Sfx } from '../audio/sfx';
import { BattleHud } from '../hud/battle-hud';
import type { Input } from '../input';
import type { Arena } from '../render/arena';
import type { Crowd } from '../render/crowd';
import type { Fx } from '../render/fx';
import { COLORS, hexCss } from '../render/look';
import type { Stage } from '../render/stage';

const GATE_COLOR = { mul: COLORS.cyan, add: COLORS.blue, sub: COLORS.red, div: COLORS.red } as const;
const ULT_COLOR = { gus: 0xffa64d, zaplynx: COLORS.yellow, frostmane: COLORS.ice, echo: 0xc28bff } as const;

export interface RunnerOptions {
  /** The scripted player drives (test mode). */
  auto: boolean;
  /** Seconds to fast-forward on start (test mode). */
  ff: number;
}

export interface RunnerDeps {
  stage: Stage;
  arena: Arena;
  crowd: Crowd;
  fx: Fx;
  sfx: Sfx;
  input: Input;
}

/**
 * Runs one battle: steps the simulation at its fixed tick, smooths rendering
 * between ticks, and turns sim events into effects, sounds and HUD updates.
 */
export class Runner {
  readonly battle: Battle;
  readonly hud: BattleHud;
  paused = false;
  private acc = 0;
  private prevCannon = 0;
  private endTimer = 0;
  private ended = false;
  private winShown = false;

  constructor(
    private readonly d: RunnerDeps,
    setup: BattleSetup,
    levelLabel: string,
    onPause: () => void,
    private readonly onEnd: (b: Battle) => void,
    private readonly opts: RunnerOptions = { auto: false, ff: 0 },
  ) {
    this.battle = new Battle(setup);
    this.hud = new BattleHud(onPause);
    d.arena.setLevel(setup.level);
    d.fx.clear();
    d.input.reset(0);
    d.input.enabled = true;
    this.hud.start(this.battle, levelLabel, setup.level.tip, setup.level.id === 0 && !opts.auto);
    // Test mode: skip ahead without effects (only state the arena must mirror).
    for (let t = 0; t < opts.ff / DT && !this.battle.over; t++) {
      this.prevCannon = this.battle.cannonX;
      this.battle.step(autoplayInput(this.battle));
      for (const e of this.battle.events) if (e.t === 'win') d.arena.onWin();
    }
  }

  /** Advances by a frame; returns the render interpolation factor. */
  frame(dt: number): number {
    const b = this.battle;
    const { input, arena } = this.d;
    if (this.paused) return 1;
    const inp = this.opts.auto ? autoplayInput(b) : input.read(dt);
    if (input.used) this.hud.hideHint();
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= DT) {
      this.acc -= DT;
      this.prevCannon = b.cannonX;
      b.step(inp);
      this.handle(b.events);
    }
    const alpha = this.acc / DT;
    arena.cannonX = this.prevCannon + (b.cannonX - this.prevCannon) * alpha;
    // Dragon's Breath flame.
    if (b.firing && LAUNCHERS[b.loadout.launcher].flame && b.phase === 'battle') {
      this.d.fx.jet(arena.cannonX, CANNON_Y + 0.8, 0.6, 1, 0.45, 5, 0xff7a1a, 6, 0.42, 0.34);
      this.d.fx.jet(arena.cannonX, CANNON_Y + 0.8, 0.6, 1, 0.25, 2, 0xffe600, 5, 0.3, 0.24);
    }
    this.hud.update(b, this.d.stage, arena.heat);
    if (b.over && !this.ended) {
      this.endTimer += dt;
      if (this.endTimer > (b.phase === 'won' ? 0.7 : 1.5)) {
        this.ended = true;
        input.enabled = false;
        this.onEnd(b);
      }
    }
    return alpha;
  }

  private handle(events: readonly BattleEvent[]): void {
    const { fx, sfx, arena, stage } = this.d;
    const b = this.battle;
    for (const e of events) {
      switch (e.t) {
        case 'fire':
          arena.onFire();
          sfx.fire(e.giant);
          fx.burst(e.x, CANNON_Y + 0.9, 0.6, e.giant ? 10 : 2, COLORS.cyan, 2, 0.2, 0.14, 0);
          break;
        case 'gate':
          arena.onGate(e.gate);
          sfx.gate(e.type, b.level.gates[e.gate]?.value ?? 2);
          fx.burst(e.x, e.y, 0.5, 4, GATE_COLOR[e.type], 2.2, 0.35, 0.14, -2);
          break;
        case 'clash':
          sfx.clash(e.big);
          fx.burst(e.x, e.y, 0.3, e.big ? 14 : 5, COLORS.blue, e.big ? 4 : 2.6, 0.35, 0.16);
          fx.burst(e.x, e.y, 0.3, e.big ? 10 : 4, COLORS.red, e.big ? 4 : 2.6, 0.35, 0.16);
          if (e.big) stage.shake = Math.max(stage.shake, 0.08);
          break;
        case 'pop':
          sfx.pop();
          fx.burst(e.x, e.y, 0.4, 8, 0xffffff, 3.5, 0.3, 0.12);
          break;
        case 'shrink':
          sfx.shrink();
          fx.burst(e.x, e.y, 0.3, 3, 0xb05cff, 1.5, 0.3, 0.12, 0);
          break;
        case 'towerHit':
          arena.onTowerHit(e.shield);
          sfx.towerHit(e.shield);
          fx.burst(e.x, TOWER_Y - 0.4, 0.8, Math.min(18, 3 + e.dmg), e.shield ? 0x9b6bff : COLORS.magenta, 4, 0.45, 0.2);
          stage.shake = Math.max(stage.shake, Math.min(0.18, 0.03 + e.dmg * 0.01));
          break;
        case 'shieldBreak':
          sfx.shieldBreak();
          fx.ring(0, TOWER_Y + 0.9, 0x9b6bff, 4.5, 0.7);
          fx.burst(0, TOWER_Y, 2, 60, 0x9b6bff, 7, 0.8, 0.25);
          stage.shake = Math.max(stage.shake, 0.35);
          this.hud.showBanner('SHIELD DOWN!', '#b48cff');
          break;
        case 'spawn':
          sfx.spawn();
          fx.burst(e.x, e.y, 0.4, 10, COLORS.red, 2.5, 0.45, 0.2, -4);
          break;
        case 'champion': {
          sfx.champion();
          fx.ring(e.x, CANNON_Y + 0.4, COLORS.yellow, 3, 0.6);
          fx.burst(e.x, CANNON_Y + 0.5, 0.5, 40, COLORS.yellow, 6, 0.6, 0.24);
          stage.shake = Math.max(stage.shake, 0.25);
          this.hud.showBanner(CHAMPIONS[e.kind].name.toUpperCase() + '!', '#ffe600');
          break;
        }
        case 'ult':
          this.ultFx(e.kind);
          break;
        case 'zap':
          sfx.zap();
          fx.bolt(e.pts, COLORS.yellow);
          break;
        case 'shatter':
          sfx.shatter();
          fx.burst(e.x, e.y, 0.4, 8, COLORS.ice, 3, 0.45, 0.15);
          break;
        case 'danger':
          sfx.danger();
          break;
        case 'coin':
          sfx.coin(e.brick);
          fx.burst(e.x, e.y, 0.4, 5, e.brick ? COLORS.blue : COLORS.gold, 2.5, 0.4, 0.16, -3);
          break;
        case 'win':
          if (this.winShown) break;
          this.winShown = true;
          arena.onWin();
          sfx.win();
          fx.ring(e.x, e.y + 0.9, COLORS.magenta, 7, 1.0, 3);
          fx.ring(e.x, e.y + 0.9, COLORS.yellow, 5, 0.8, 3);
          fx.burst(e.x, e.y + 0.9, 2, 140, COLORS.magenta, 9, 1.1, 0.3);
          fx.burst(e.x, e.y + 0.9, 2, 90, COLORS.gold, 8, 1.2, 0.26);
          fx.burst(e.x, e.y + 0.9, 2, 50, COLORS.cyan, 7, 1.0, 0.22);
          stage.shake = 0.9;
          this.hud.doFlash('rgba(255,43,214,0.55)');
          this.hud.showBanner('TOWER DOWN!', hexCss(COLORS.cyan));
          setTimeout(() => this.hud.showToast('Loot swarm! Grab the gold and bricks!', 2800), 900);
          break;
        case 'lose':
          sfx.lose();
          fx.burst(e.x, CANNON_Y, 0.5, 80, COLORS.red, 7, 1.0, 0.28);
          fx.ring(e.x, CANNON_Y, COLORS.red, 4, 0.8);
          stage.shake = 0.8;
          this.hud.doFlash('rgba(255,59,107,0.6)');
          this.hud.showBanner('BREACHED!', hexCss(COLORS.red));
          break;
      }
    }
  }

  private ultFx(kind: keyof typeof ULT_COLOR): void {
    const { fx, sfx, stage } = this.d;
    const b = this.battle;
    const col = ULT_COLOR[kind];
    sfx.ult();
    stage.shake = Math.max(stage.shake, 0.7);
    this.hud.doFlash(hexCss(col) + '99');
    this.hud.showBanner(CHAMPIONS[kind].ult.toUpperCase() + '!', hexCss(col));
    fx.ring(0, 8, col, 10, 1.0, 3);
    const u = b.units;
    let shown = 0;
    if (kind === 'gus') {
      for (let k = 0; k < 9; k++) fx.burst(-4 + k, 6 + (k % 3) * 3, 3, 26, k % 2 ? 0xffa64d : 0x8a6a4a, 6, 1.0, 0.32);
    }
    for (let i = 0; i < u.n && shown < 14; i++) {
      if (kind === 'echo' ? u.side[i] === SIDE_RED : u.side[i] !== SIDE_RED) continue;
      const x = u.x[i] ?? 0;
      const y = u.y[i] ?? 0;
      shown++;
      if (kind === 'zaplynx') fx.bolt([x + (Math.random() - 0.5) * 2, y + 3, x, y], COLORS.yellow, 0.3);
      else if (kind === 'frostmane') fx.burst(x, y, 0.5, 6, COLORS.ice, 2, 0.8, 0.2, -1);
      else if (kind === 'echo') fx.burst(x, y, 0.5, 6, 0xc28bff, 2, 0.6, 0.2, -1);
    }
  }
}
