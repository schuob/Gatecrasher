import { Battle } from '../sim/battle';
import { autoplayInput } from '../sim/autoplay';
import { DT } from '../sim/config';
import {
  applyOutcome, battleMods, buyCard, type CardId, difficultyUnlocked, levelUnlocked, type SaveData, upgradeBuilding, validLoadout,
  type BuildingId,
} from '../sim/economy';
import { LEVELS, starTargets } from '../sim/levels';
import { computeScore, computeStars } from '../sim/scoring';
import { AudioEngine } from './audio/engine';
import { Music, type TrackName } from './audio/music';
import { Sfx } from './audio/sfx';
import { Runner } from './game/runner';
import { div } from './hud/dom';
import type { Loader } from './hud/loader';
import { baseScreen, cardsScreen, loadoutScreen, mapScreen, pauseScreen, resultScreen, type ScreenCtx } from './hud/screens';
import { CSS } from './hud/styles';
import { Input } from './input';
import { Arena } from './render/arena';
import { Crowd } from './render/crowd';
import { Fx } from './render/fx';
import { loadModels } from './render/models';
import { Stage } from './render/stage';
import { loadSave, storeSave } from './save';
import { FrameCapture } from './capture';
import { Effects } from './game/effects';
import { Labels } from './hud/labels';
import { readTestMode, seedMathRandom, type TestMode } from './testmode';

/** Particle count multiplier: low effects keeps 35%, reduced motion 40% (both: 15%). */
function fxDensity(lowFx: boolean, reducedMotion: boolean): number {
  return (lowFx ? 0.35 : 1) * (reducedMotion ? 0.4 : 1);
}

/** Test mode: every level cleared once, buildings maxed, plenty of gold (never stored). */
function unlockedSave(s: SaveData): SaveData {
  const records: SaveData['records'] = {};
  for (const l of LEVELS) records[l.id + ':normal'] = { best: 0, stars: 1 };
  return { ...s, gold: 99999, bricks: 9999, records, buildings: { hall: 5, forge: 4, barracks: 4, shrine: 2, mint: 1 } };
}

type Screen = { k: 'map' } | { k: 'loadout'; level: number } | { k: 'base' } | { k: 'cards' } | { k: 'battle'; level: number } | { k: 'results' };

const WORLD_TRACK: readonly TrackName[] = ['meadow', 'canyon', 'fortress'];
/** The attract-mode battle that plays behind the menus. */
const DEMO_LEVEL = 3;

export class App {
  private save: SaveData;
  private readonly ui: HTMLElement;
  private readonly screenLayer: HTMLElement;
  private readonly hudLayer: HTMLElement;
  private readonly pauseLayer: HTMLElement;
  private screen: Screen = { k: 'map' };
  private runner: Runner | null = null;
  private demo: Battle | null = null;
  private demoAcc = 0;
  private last = performance.now();
  private time = 0;
  private tm: TestMode = readTestMode('');
  private capture: FrameCapture | null = null;
  private readonly effects: Effects;
  private readonly labels = new Labels();

  private constructor(
    private readonly stage: Stage,
    private readonly arena: Arena,
    private readonly crowd: Crowd,
    private readonly fx: Fx,
    private readonly audio: AudioEngine,
    private readonly sfx: Sfx,
    private readonly music: Music,
    private readonly input: Input,
    save: SaveData,
  ) {
    this.save = save;
    this.ui = div('');
    this.ui.id = 'ui';
    stage.el.appendChild(this.ui);
    this.effects = new Effects(fx, arena, stage);
    this.hudLayer = div('layer');
    this.screenLayer = div('layer');
    this.pauseLayer = div('layer hidden');
    this.ui.append(this.labels.root, this.hudLayer, this.screenLayer, this.pauseLayer);
    window.addEventListener('keydown', (e) => this.onKey(e));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.runner && !this.runner.paused && !this.runner.battle.over) this.setPaused(true);
    });
  }

  static async boot(root: HTMLElement, loader: Loader): Promise<App> {
    await loader.step(0.1, 'Setting up the arena');
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    const tm = readTestMode(location.search);
    if (tm.seed !== null) seedMathRandom(tm.seed);
    let save = loadSave();
    if (tm.unlock) save = unlockedSave(save);
    if (tm.launcher || tm.mob || tm.champion) {
      save = { ...save, loadout: { launcher: tm.launcher ?? save.loadout.launcher, mob: tm.mob ?? save.loadout.mob, champion: tm.champion ?? save.loadout.champion } };
    }
    if (tm.difficulty) save = { ...save, difficulty: tm.difficulty };
    const stage = new Stage(root, tm.size);
    stage.setLowFx(save.lowFx);
    await loader.step(0.3, 'Loading models');
    const models = await loadModels((f) => void loader.step(0.3 + f * 0.4, 'Loading models'));
    await loader.step(0.75, 'Building the neon');
    const arena = new Arena(models);
    const crowd = new Crowd(models);
    const fx = new Fx();
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    stage.reducedMotion = reduced;
    fx.lifeMul = reduced ? 0.6 : 1;
    fx.density = fxDensity(save.lowFx, reduced);
    crowd.setRingStyle(save.lowFx, reduced);
    stage.scene.add(arena.group, crowd.group, fx.group);
    const audio = new AudioEngine(save.muted);
    const sfx = new Sfx(audio);
    const music = new Music(audio);
    const input = new Input(stage, stage.renderer.domElement);
    await loader.step(0.9, 'Warming up the shaders');
    const app = new App(stage, arena, crowd, fx, audio, sfx, music, input, save);
    app.tm = tm;
    app.startDemo();
    if (tm.level !== null && tm.screen === 'loadout') app.go({ k: 'loadout', level: tm.level });
    else if (tm.level !== null) app.startBattle(tm.level);
    else if (tm.screen === 'base' || tm.screen === 'cards') app.go({ k: tm.screen });
    else app.go({ k: 'map' });
    if (tm.capture > 0) app.capture = new FrameCapture(stage.renderer.domElement, app.ui, CSS, tm.capture);
    stage.renderer.compile(stage.scene, stage.camera);
    await loader.step(1, 'Ready');
    app.last = performance.now();
    app.next();
    return app;
  }

  // ---- Screens ----

  private ctx(): ScreenCtx {
    return {
      save: this.save,
      muted: this.audio.isMuted,
      lowFx: this.stage.low,
      toggleMute: () => this.toggleMute(),
      toggleLowFx: () => this.toggleLowFx(),
      click: () => this.sfx.click(),
    };
  }

  private setSave(s: SaveData): void {
    this.save = s;
    if (!this.tm.unlock) storeSave(s);
  }

  private go(s: Screen): void {
    this.screen = s;
    this.render();
  }

  private render(): void {
    const s = this.screen;
    const ctx = this.ctx();
    this.screenLayer.replaceChildren();
    if (s.k !== 'battle' && s.k !== 'results') this.music.play('menu');
    switch (s.k) {
      case 'map':
        this.screenLayer.append(
          mapScreen(ctx, {
            pick: (level) => this.go({ k: 'loadout', level }),
            base: () => this.go({ k: 'base' }),
            cards: () => this.go({ k: 'cards' }),
            rerender: () => this.render(),
          }),
        );
        break;
      case 'loadout': {
        // Fix up anything locked before showing it.
        const lo = validLoadout(this.save);
        const diff = difficultyUnlocked(this.save, s.level, this.save.difficulty) ? this.save.difficulty : 'normal';
        if (lo.launcher !== this.save.loadout.launcher || lo.mob !== this.save.loadout.mob || lo.champion !== this.save.loadout.champion || diff !== this.save.difficulty) {
          this.setSave({ ...this.save, loadout: lo, difficulty: diff });
        }
        this.screenLayer.append(
          loadoutScreen(this.ctx(), s.level, {
            back: () => this.go({ k: 'map' }),
            battle: () => this.startBattle(s.level),
            rerender: () => this.render(),
            change: (fn) => {
              this.setSave(fn(this.save));
              this.render();
            },
          }),
        );
        break;
      }
      case 'base':
        this.screenLayer.append(baseScreen(ctx, { back: () => this.go({ k: 'map' }), upgrade: (id) => this.upgrade(id) }));
        break;
      case 'cards':
        this.screenLayer.append(cardsScreen(ctx, { back: () => this.go({ k: 'map' }), buy: (id) => this.buy(id) }));
        break;
      case 'battle':
      case 'results':
        break;
    }
  }

  private upgrade(id: BuildingId): void {
    const s = upgradeBuilding(this.save, id);
    if (s !== this.save) {
      this.sfx.buy();
      this.setSave(s);
    }
    this.render();
  }

  private buy(id: CardId): void {
    const s = buyCard(this.save, id);
    if (s !== this.save) {
      this.sfx.buy();
      this.setSave(s);
    }
    this.render();
  }

  // ---- Battle ----

  private startBattle(levelId: number): void {
    const level = LEVELS[levelId];
    if (!level || (!levelUnlocked(this.save, levelId) && !this.tm.unlock)) return;
    const loadout = validLoadout(this.save);
    const difficulty = difficultyUnlocked(this.save, levelId, this.save.difficulty) ? this.save.difficulty : 'normal';
    this.demo = null;
    this.screen = { k: 'battle', level: levelId };
    this.screenLayer.replaceChildren();
    this.pauseLayer.classList.add('hidden');
    const label = `${levelId + 1} · ${level.name}` + (difficulty !== 'normal' ? ` · ${difficulty}` : '');
    this.runner = new Runner(
      { stage: this.stage, arena: this.arena, crowd: this.crowd, fx: this.fx, sfx: this.sfx, input: this.input },
      { level, difficulty, loadout, mods: battleMods(this.save, loadout), seed: this.tm.seed ?? (Date.now() & 0xffff) + 1 },
      label,
      () => this.setPaused(true),
      (b) => this.endBattle(levelId, b),
      { auto: this.tm.auto, ff: this.tm.ff, launch: this.tm.launch },
    );
    this.hudLayer.replaceChildren(this.runner.hud.root);
    this.music.play(WORLD_TRACK[level.world] ?? 'meadow');
  }

  private endBattle(levelId: number, b: Battle): void {
    const level = LEVELS[levelId];
    if (!level) return;
    const res = b.result();
    const score = computeScore(res);
    const stars = computeStars(res.won, score.total, starTargets(level, b.difficulty));
    const applied = applyOutcome(this.save, levelId, b.difficulty, { won: res.won, score, stars, gold: res.gold, bricks: res.bricks });
    this.setSave(applied.save);
    this.screen = { k: 'results' };
    const nextId = levelId + 1;
    const hasNext = res.won && nextId < LEVELS.length && levelUnlocked(this.save, nextId);
    let unlocked: string | null = null;
    if (applied.unlockedLevel !== null) unlocked = `Level ${applied.unlockedLevel + 1} unlocked!`;
    if (res.won && b.difficulty === 'normal' && stars > 0 && (this.save.records[`${levelId}:hard`]?.stars ?? 0) === 0) {
      unlocked = (unlocked ? unlocked + ' ' : '') + 'Hard mode open for this level.';
    }
    this.music.play('none');
    this.screenLayer.replaceChildren(
      resultScreen(
        { won: res.won, score, stars, gold: res.gold, bricks: res.bricks, newBest: applied.newBest, unlocked, levelName: `${levelId + 1} · ${level.name} · ${b.difficulty}` },
        (i) => this.sfx.star(i),
        {
          cont: () => this.leaveBattle({ k: 'map' }),
          retry: () => this.startBattle(levelId),
          next: hasNext ? () => this.leaveBattle({ k: 'loadout', level: nextId }) : null,
        },
      ),
    );
  }

  private leaveBattle(to: Screen): void {
    this.runner = null;
    this.input.enabled = false;
    this.hudLayer.replaceChildren();
    this.pauseLayer.classList.add('hidden');
    this.startDemo();
    this.go(to);
  }

  private setPaused(p: boolean): void {
    const r = this.runner;
    if (!r || r.battle.over) return;
    r.paused = p;
    this.input.enabled = !p;
    this.pauseLayer.classList.toggle('hidden', !p);
    if (p) this.renderPause();
  }

  private renderPause(): void {
    const level = this.screen.k === 'battle' ? this.screen.level : 0;
    this.pauseLayer.replaceChildren(
      pauseScreen(this.ctx(), {
        resume: () => this.setPaused(false),
        retry: () => this.startBattle(level),
        quit: () => this.leaveBattle({ k: 'map' }),
        rerender: () => this.renderPause(),
      }),
    );
  }

  private startDemo(): void {
    const level = LEVELS[DEMO_LEVEL];
    if (!level) return;
    this.demo = new Battle({
      level,
      difficulty: 'easy',
      loadout: { launcher: 'rattler', mob: 'pip', champion: 'gus' },
      mods: { fireRateMul: 1, champMul: 1, meterMul: 1, ultUnlocked: true, mobTier: 0, champTier: 0, goldMul: 1 },
      seed: (Date.now() & 0xfff) + 1,
    });
    this.arena.setLevel(level);
    this.fx.clear();
  }

  // ---- Settings ----

  private toggleMute(): void {
    this.audio.setMuted(!this.audio.isMuted);
    this.setSave({ ...this.save, muted: this.audio.isMuted });
  }

  private toggleLowFx(): void {
    const low = !this.stage.low;
    this.stage.setLowFx(low);
    this.fx.density = fxDensity(low, this.stage.reducedMotion);
    this.crowd.setRingStyle(low, this.stage.reducedMotion);
    this.setSave({ ...this.save, lowFx: low });
  }

  private onKey(e: KeyboardEvent): void {
    if (e.repeat) return;
    if (e.code === 'KeyM') {
      this.toggleMute();
      if (this.screen.k !== 'battle' && this.screen.k !== 'results') this.render();
      else if (this.runner?.paused) this.renderPause();
    } else if (e.code === 'KeyF') {
      this.toggleLowFx();
      if (this.runner?.paused) this.renderPause();
    } else if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.runner && !this.runner.battle.over) this.setPaused(!this.runner.paused);
    }
  }

  // ---- Frame loop ----

  private loop(now: number): void {
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.time += dt;
    let battle: Battle | null = null;
    let alpha = 1;
    if (this.runner) {
      alpha = this.runner.frame(dt);
      battle = this.runner.battle;
    } else if (this.demo) {
      const d = this.demo;
      this.demoAcc += dt;
      let prevX = d.cannonX;
      while (this.demoAcc >= DT) {
        this.demoAcc -= DT;
        prevX = d.cannonX;
        d.step(autoplayInput(d, { skill: 0.9 }));
        this.effects.handle(d, d.events);
      }
      alpha = this.demoAcc / DT;
      this.arena.cannonX = prevX + (d.cannonX - prevX) * alpha;
      this.effects.frame(d, dt, this.arena.cannonX);
      battle = d;
      if (d.over || d.time > 90) this.startDemo();
    }
    this.arena.update(battle, alpha, this.time, dt);
    this.crowd.update(battle, alpha, this.time);
    this.labels.update(battle, this.stage, alpha, this.runner !== null && this.screen.k === 'battle');
    this.fx.setViewportHeight(this.stage.height);
    this.fx.update(dt);
    this.stage.render(dt);
    this.capture?.grab(this.stage.width, this.stage.height);
    this.next();
  }

  private next(): void {
    if (this.tm.fixed) setTimeout(() => this.loop(this.last + 1000 / 60), 1000 / 60);
    else requestAnimationFrame((t) => this.loop(t));
  }
}
