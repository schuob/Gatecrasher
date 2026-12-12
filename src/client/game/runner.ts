import { autoplayInput } from '../../sim/autoplay';
import { Battle, type BattleEvent, type BattleSetup } from '../../sim/battle';
import { CHAMPIONS, DT } from '../../sim/config';
import type { Sfx } from '../audio/sfx';
import { BattleHud } from '../hud/battle-hud';
import type { Input } from '../input';
import type { Arena } from '../render/arena';
import type { Crowd } from '../render/crowd';
import type { Fx } from '../render/fx';
import { COLORS, hexCss } from '../render/look';
import type { Stage } from '../render/stage';
import { Effects } from './effects';

const ULT_COLOR = { gus: 0xffa64d, zaplynx: COLORS.yellow, frostmane: COLORS.ice, echo: 0xc28bff } as const;

export interface RunnerOptions {
  /** The scripted player drives (test mode). */
  auto: boolean;
  /** Seconds to fast-forward on start (test mode). */
  ff: number;
  /** Launch the champion once the fast-forward ends (test mode). */
  launch?: boolean;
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
  readonly effects: Effects;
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
    this.effects = new Effects(d.fx, d.arena, d.stage);
    d.arena.setLevel(setup.level);
    d.fx.clear();
    d.input.reset(0);
    d.input.enabled = true;
    // Test mode skips the level tip when fast-forwarding (it would cover the tower in screenshots).
    this.hud.start(this.battle, levelLabel, opts.ff > 0 ? '' : setup.level.tip, setup.level.id === 0 && !opts.auto);
    // Test mode: skip ahead without effects (only state the arena must mirror).
    const champ = this.battle.loadout.champion;
    const launchAt = Math.max(0, Math.round((opts.ff - 0.9) / DT));
    for (let t = 0; t < opts.ff / DT && !this.battle.over; t++) {
      if (opts.launch && champ && t === launchAt && this.battle.phase === 'battle') this.battle.launchChampion(champ);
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
      this.effects.handle(b, b.events);
      this.react(b.events);
    }
    const alpha = this.acc / DT;
    arena.cannonX = this.prevCannon + (b.cannonX - this.prevCannon) * alpha;
    this.effects.frame(b, dt, arena.cannonX);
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

  /** Sounds and HUD reactions (visual effects live in Effects). */
  private react(events: readonly BattleEvent[]): void {
    const { sfx } = this.d;
    for (const e of events) {
      switch (e.t) {
        case 'fire':
          sfx.fire(e.giant);
          break;
        case 'gate':
          sfx.gate(e.type, e.value);
          break;
        case 'clash':
          sfx.clash(e.big);
          break;
        case 'pop':
          sfx.pop();
          break;
        case 'shrink':
          sfx.shrink();
          break;
        case 'towerHit':
          sfx.towerHit(e.shield);
          break;
        case 'shieldBreak':
          sfx.shieldBreak();
          this.hud.showBanner('SHIELD DOWN!', '#b48cff');
          break;
        case 'breakerHit':
          sfx.breakerHit();
          break;
        case 'breakerBreak':
          sfx.breakerBreak();
          this.hud.showBanner('SMASHED!', '#ffc94a');
          break;
        case 'breakerSpawn':
          sfx.breakerSpawn();
          break;
        case 'spawn':
          sfx.spawn();
          break;
        case 'champion':
          sfx.champion();
          this.hud.showBanner(CHAMPIONS[e.kind].name.toUpperCase() + '!', '#ffe600');
          break;
        case 'ult':
          sfx.ult();
          this.hud.doFlash(hexCss(ULT_COLOR[e.kind]) + '99');
          this.hud.showBanner(CHAMPIONS[e.kind].ult.toUpperCase() + '!', hexCss(ULT_COLOR[e.kind]));
          break;
        case 'zap':
          sfx.zap();
          break;
        case 'shatter':
          sfx.shatter();
          break;
        case 'danger':
          sfx.danger();
          break;
        case 'coin':
          sfx.coin(e.brick);
          break;
        case 'win':
          if (this.winShown) break;
          this.winShown = true;
          sfx.win();
          this.hud.doFlash('rgba(255,43,214,0.55)');
          this.hud.showBanner('TOWER DOWN!', hexCss(COLORS.cyan));
          setTimeout(() => this.hud.showToast('Loot swarm! Grab the gold and bricks!', 2800), 900);
          break;
        case 'lose':
          sfx.lose();
          this.hud.doFlash('rgba(255,59,107,0.6)');
          this.hud.showBanner('BREACHED!', hexCss(COLORS.red));
          break;
      }
    }
  }
}
