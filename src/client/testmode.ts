/*
 * URL switches for automated screenshots and clips (headless Chrome can't be
 * driven interactively here). None of them are saved; normal play ignores them.
 *
 *   ?level=4&diff=normal   jump straight into a battle (1-based level)
 *   &auto=1                the scripted player fires and aims
 *   &ff=12                 fast-forward the battle this many seconds on start
 *   &launch=1              launch the loadout's champion during the fast-forward, ~0.9 s before
 *                          it ends, so it has walked clear of the launch effects for the shot
 *   &seed=7                fixed battle seed (and fixed effect randomness)
 *   &screen=loadout        open a menu screen instead (map, loadout, base, cards)
 *   &unlock=1              pretend every level, launcher and champion is unlocked
 *   &vw=390&vh=844         force the stage size and pin it top-left (phone shots)
 *   &capture=60            post every 2nd frame (of N) to /frame for a clip
 *   &fixed=1               drive frames with setTimeout at a fixed 1/60 s (headless virtual
 *                          time only fires requestAnimationFrame once); implied by capture
 *   &launcher=bertha&mob=knight&champ=gus   override the loadout
 */

import { CHAMPION_ORDER, DIFFICULTIES, type Difficulty, LAUNCHER_ORDER, type ChampionId, type LauncherId, PLAYER_MOBS, type PlayerMobId } from '../sim/config';
import { oneOf } from '../sim/economy';

export interface TestMode {
  level: number | null;
  difficulty: Difficulty | null;
  auto: boolean;
  ff: number;
  launch: boolean;
  seed: number | null;
  screen: 'map' | 'loadout' | 'base' | 'cards' | null;
  unlock: boolean;
  size: { w: number; h: number } | null;
  capture: number;
  fixed: boolean;
  launcher: LauncherId | null;
  mob: PlayerMobId | null;
  champion: ChampionId | null;
}

const SCREENS = ['map', 'loadout', 'base', 'cards'] as const;

export function readTestMode(search: string): TestMode {
  const q = new URLSearchParams(search);
  const num = (k: string): number | null => {
    const v = q.get(k);
    if (v === null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const vw = num('vw');
  const vh = num('vh');
  const level = num('level');
  const diff = q.get('diff');
  const screen = q.get('screen');
  const launcher = q.get('launcher');
  const mob = q.get('mob');
  const champ = q.get('champ');
  return {
    level: level !== null ? Math.max(0, Math.floor(level) - 1) : null,
    difficulty: oneOf(DIFFICULTIES, diff) ? diff : null,
    auto: q.get('auto') === '1',
    ff: Math.max(0, num('ff') ?? 0),
    launch: q.get('launch') === '1',
    seed: num('seed'),
    screen: oneOf(SCREENS, screen) ? screen : null,
    unlock: q.get('unlock') === '1',
    size: vw && vh ? { w: vw, h: vh } : null,
    capture: Math.max(0, Math.floor(num('capture') ?? 0)),
    fixed: q.get('fixed') === '1' || (num('capture') ?? 0) > 0,
    launcher: oneOf(LAUNCHER_ORDER, launcher) ? launcher : null,
    mob: oneOf(PLAYER_MOBS, mob) ? mob : null,
    champion: oneOf(CHAMPION_ORDER, champ) ? champ : null,
  };
}

/** Replaces Math.random with a seeded generator so effects repeat exactly. */
export function seedMathRandom(seed: number): void {
  let s = seed >>> 0 || 1;
  Math.random = (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
