import {
  CHAMPION_ORDER, CHAMPIONS, DIFFICULTIES, type Difficulty, LAUNCHER_ORDER, LAUNCHERS, MOBS, PLAYER_MOBS, TIER_MUL, TIER_NAMES,
} from '../../sim/config';
import {
  BUILDING_ORDER, BUILDINGS, type BuildingId, buildingCost, CARD_ORDER, type CardId, cardCost, cardRefusal, championUnlocked,
  difficultyUnlocked, isChampionCard, launcherUnlocked, levelUnlocked, MOB_UNLOCK, mobUnlocked, type Refusal, type SaveData,
  starsFor, bestStars, upgradeRefusal,
} from '../../sim/economy';
import { LEVELS, parFor, starTargets, WORLDS } from '../../sim/levels';
import type { ScoreBreakdown } from '../../sim/scoring';
import { brickIcon, button, coinIcon, div, el, fmt, stars } from './dom';

/** What the screens need from the app. */
export interface ScreenCtx {
  save: SaveData;
  muted: boolean;
  lowFx: boolean;
  toggleMute(): void;
  toggleLowFx(): void;
  click(): void;
}

function resBar(s: SaveData): HTMLElement {
  const gold = div('res', coinIcon(), fmt(s.gold));
  const bricks = div('res', brickIcon(), fmt(s.bricks));
  const d = div('', gold, bricks);
  d.style.display = 'flex';
  d.style.gap = '8px';
  return d;
}

function muteBtn(ctx: ScreenCtx, after: () => void): HTMLButtonElement {
  return button(ctx.muted ? '🔇' : '🔊', 'iconbtn' + (ctx.muted ? ' off' : ''), () => {
    ctx.toggleMute();
    after();
  });
}

export interface MapActions {
  pick(level: number): void;
  base(): void;
  cards(): void;
  rerender(): void;
}

export function mapScreen(ctx: ScreenCtx, a: MapActions): HTMLElement {
  const s = ctx.save;
  const scr = div('screen');
  const top = div('topbar', resBar(s), div('sp'), muteBtn(ctx, a.rerender));
  const body = div('scroll');
  body.append(div('logo big', 'GATECRASHER'), div('tagline', 'Multiply your crowd · crash the gate'));
  let next = -1;
  for (const l of LEVELS) if (levelUnlocked(s, l.id) && bestStars(s, l.id) === 0 && next < 0) next = l.id;
  WORLDS.forEach((w, wi) => {
    const levels = LEVELS.filter((l) => l.world === wi);
    const got = levels.reduce((t, l) => t + DIFFICULTIES.reduce((u, d) => u + starsFor(s, l.id, d), 0), 0);
    const card = div('world panel w' + wi);
    card.append(el('h2', '', `World ${wi + 1} · ${w.name}`), div('sub', el('span', '', w.blurb), el('span', '', `★ ${got}/${levels.length * 9}`)));
    const nodes = div('nodes');
    for (const l of levels) {
      const open = levelUnlocked(s, l.id);
      const n = button('', 'node' + (open ? '' : ' locked') + (l.id === next ? ' next' : ''), () => {
        if (!open) return;
        ctx.click();
        a.pick(l.id);
      });
      n.append(div('disc', open ? String(l.id + 1) : '🔒'), stars(bestStars(s, l.id)), div('nm', l.name));
      if (starsFor(s, l.id, 'hard') > 0) n.title = 'Hard cleared';
      nodes.append(n);
    }
    card.append(nodes);
    body.append(card);
  });
  const keys = div('note', 'Hold to fire, drag to aim · release with a full meter to launch your champion · M mute · F low effects');
  body.append(keys);
  const bottom = div('bottombar', button('Base', 'btn magenta', () => (ctx.click(), a.base())), button('Cards', 'btn', () => (ctx.click(), a.cards())));
  scr.append(top, body, bottom);
  return scr;
}

export interface LoadoutActions {
  back(): void;
  battle(): void;
  rerender(): void;
  change(fn: (s: SaveData) => SaveData): void;
}

function lockText(r: string): HTMLElement {
  return div('d', '🔒 ' + r);
}

export function loadoutScreen(ctx: ScreenCtx, levelId: number, a: LoadoutActions): HTMLElement {
  const s = ctx.save;
  const level = LEVELS[levelId];
  const scr = div('screen');
  if (!level) return scr;
  // The level name gets its own line: next to the back button and resources it won't fit a phone.
  const top = div('topbar', button('‹', 'iconbtn', () => (ctx.click(), a.back())), div('sp'), resBar(s));
  const body = div('scroll');
  body.append(div('title level', `${level.id + 1} · ${level.name}`), div('tip', level.tip));

  const lo = s.loadout;
  body.append(div('sect', 'Launcher'));
  const lt = div('tiles');
  for (const id of LAUNCHER_ORDER) {
    const L = LAUNCHERS[id];
    const open = launcherUnlocked(s, id);
    const t = button('', 'tile' + (lo.launcher === id ? ' sel' : '') + (open ? '' : ' locked'), () => {
      if (!open) return;
      ctx.click();
      a.change((v) => ({ ...v, loadout: { ...v.loadout, launcher: id } }));
    });
    t.append(div('nm', L.name), open ? div('d', L.blurb) : lockText(`Forge ${L.forge}`));
    lt.append(t);
  }
  body.append(lt);

  body.append(div('sect', 'Mob'));
  const mt = div('tiles');
  for (const id of PLAYER_MOBS) {
    const m = MOBS[id];
    const open = mobUnlocked(s, id);
    const tier = s.cards[id];
    const t = button('', 'tile' + (lo.mob === id ? ' sel' : '') + (open ? '' : ' locked'), () => {
      if (!open) return;
      ctx.click();
      a.change((v) => ({ ...v, loadout: { ...v.loadout, mob: id } }));
    });
    t.append(div('nm', tier >= 3 ? m.legendName : m.name));
    if (open) t.append(div('tier t' + tier, TIER_NAMES[tier] ?? ''), div('d', `${m.hp} HP · ${m.atk} atk · speed ${m.speed}`));
    else t.append(lockText(`Clear ${MOB_UNLOCK[id]} levels`));
    mt.append(t);
  }
  body.append(mt);

  body.append(div('sect', 'Champion'));
  const ct = div('tiles');
  for (const id of CHAMPION_ORDER) {
    const c = CHAMPIONS[id];
    const open = championUnlocked(s, id);
    const tier = s.cards[id];
    const t = button('', 'tile' + (lo.champion === id ? ' sel' : '') + (open ? '' : ' locked'), () => {
      if (!open) return;
      ctx.click();
      a.change((v) => ({ ...v, loadout: { ...v.loadout, champion: id } }));
    });
    t.append(div('nm', tier >= 3 ? c.legendName : c.name));
    if (open) t.append(div('d', c.ability), div('d', `Ult · ${c.ult}${s.buildings.hall >= 3 ? '' : ' (Hall 3)'}`));
    else t.append(lockText(`Reach level ${c.unlockLevel + 1}`));
    ct.append(t);
  }
  body.append(ct);

  body.append(div('sect', 'Difficulty'));
  const tabs = div('tabs');
  for (const d of DIFFICULTIES) {
    const open = difficultyUnlocked(s, levelId, d);
    const t = button('', 'tile' + (s.difficulty === d ? ' sel' : '') + (open ? '' : ' locked'), () => {
      if (!open) return;
      ctx.click();
      a.change((v) => ({ ...v, difficulty: d }));
    });
    t.append(div('nm', d[0]?.toUpperCase() + d.slice(1)), stars(starsFor(s, levelId, d)));
    if (!open) t.append(div('d', 'Win Normal'));
    tabs.append(t);
  }
  body.append(tabs);
  const diff: Difficulty = difficultyUnlocked(s, levelId, s.difficulty) ? s.difficulty : 'normal';
  const [t2, t3] = starTargets(level, diff);
  const rec = s.records[`${levelId}:${diff}`];
  const info = div('diffinfo panel');
  const kv = (k: string, v: string | Node): void => {
    info.append(div('k', k), div('v', v));
  };
  kv('★★ target', fmt(t2));
  kv('★★★ target', fmt(t3));
  kv('Par time', parFor(level, diff) + ' s');
  kv('Best', rec ? fmt(rec.best) : '—');
  if (diff === 'hard') kv('Loot', '2× on Hard');
  body.append(info);

  const bottom = div('bottombar', button('Battle', 'btn yellow big', () => (ctx.click(), a.battle())));
  scr.append(top, body, bottom);
  return scr;
}

export interface ResultInfo {
  won: boolean;
  score: ScoreBreakdown;
  stars: number;
  gold: number;
  bricks: number;
  newBest: boolean;
  unlocked: string | null;
  levelName: string;
}

export function resultScreen(r: ResultInfo, onStar: (i: number) => void, a: { cont(): void; retry(): void; next: (() => void) | null }): HTMLElement {
  const scr = div('screen');
  const box = div('result');
  box.append(el('h1', r.won ? 'win' : 'lose', r.won ? 'VICTORY' : 'DEFEAT'), div('note', r.levelName));
  const st = stars(r.stars, 3, 'stars big');
  st.querySelectorAll('.star.on').forEach((s, i) => {
    if (s instanceof HTMLElement) s.style.animationDelay = 0.35 + i * 0.35 + 's';
    setTimeout(() => onStar(i), 350 + i * 350);
  });
  box.append(st);
  if (r.won) {
    const bd = div('breakdown panel');
    const rows: [string, number][] = [
      ['Victory', r.score.victory],
      ['Speed', r.score.speed],
      ['Efficiency', r.score.efficiency],
      ['Safety', r.score.safety],
      ['Loot', r.score.loot],
    ];
    rows.forEach(([k, v], i) => {
      const row = div('row', el('span', 'k', k), el('span', 'v', fmt(v)));
      row.style.animationDelay = 0.2 + i * 0.12 + 's';
      bd.append(row);
    });
    const tot = div('row total', el('span', 'k', 'Score'), el('span', 'v', fmt(r.score.total)));
    tot.style.animationDelay = 0.2 + rows.length * 0.12 + 's';
    bd.append(tot);
    box.append(bd);
    if (r.newBest) box.append(div('badge', 'New best!'));
  } else {
    box.append(div('note', 'A red reached your cannon line. Shoot the reds before they break through!'));
  }
  box.append(div('loot', div('res', coinIcon(), '+' + fmt(r.gold)), div('res', brickIcon(), '+' + fmt(r.bricks))));
  if (r.unlocked) box.append(div('note', r.unlocked));
  const btns = div('bottombar');
  btns.append(button('Retry', 'btn ghost', a.retry));
  if (a.next) btns.append(button('Next', 'btn yellow', a.next));
  btns.append(button('Map', 'btn', a.cont));
  box.append(btns);
  scr.append(box);
  return scr;
}

const REFUSAL_TEXT: Record<Exclude<Refusal, null>, string> = {
  max: 'Max level',
  hall: 'Upgrade the Command Hall first',
  gold: 'Not enough gold',
  bricks: 'Not enough bricks',
  barracks: 'Needs a higher Barracks',
  locked: 'Not unlocked yet',
};

function effectText(id: BuildingId, lvl: number): string {
  switch (id) {
    case 'hall':
      return `Others capped at Lv${lvl}` + (lvl >= 3 ? ' · Ultimates unlocked' : ' · Ultimates at Lv3');
    case 'forge':
      return `+${lvl * 5}% fire rate · ${LAUNCHER_ORDER.filter((l) => LAUNCHERS[l].forge <= lvl).map((l) => LAUNCHERS[l].name).join(', ')}`;
    case 'barracks':
      return `Card tiers up to ${TIER_NAMES[Math.max(0, lvl - 1)] ?? 'Common'}`;
    case 'shrine':
      return `+${lvl * 15}% champion HP & damage · meter ${lvl * 7}% faster`;
    case 'mint':
      return `+${lvl * 10}% gold from loot`;
  }
}

export function baseScreen(ctx: ScreenCtx, a: { back(): void; upgrade(id: BuildingId): void }): HTMLElement {
  const s = ctx.save;
  const scr = div('screen');
  scr.append(div('topbar', button('‹', 'iconbtn', () => (ctx.click(), a.back())), div('title', 'Base'), div('sp'), resBar(s)));
  const body = div('scroll');
  for (const id of BUILDING_ORDER) {
    const b = BUILDINGS[id];
    const lvl = s.buildings[id];
    const card = div('bldg panel');
    const pips = div('pips');
    for (let i = 1; i <= b.max; i++) pips.append(el('i', i <= lvl ? 'on' : ''));
    const left = div('', div('nm', `${b.name} · Lv${lvl}`), pips);
    const cost = buildingCost(id, lvl);
    const why = upgradeRefusal(s, id);
    const right = div('upg');
    if (cost) {
      const c = div('cost');
      const g = el('span', s.gold < cost.gold ? 'bad' : '', fmt(cost.gold));
      const k = el('span', s.bricks < cost.bricks ? 'bad' : '', fmt(cost.bricks));
      c.append(coinIcon(true), g, brickIcon(true), k);
      const btn = button('Upgrade', 'btn magenta', () => a.upgrade(id));
      btn.disabled = why !== null;
      right.append(c, btn);
      if (why) right.append(div('why', REFUSAL_TEXT[why]));
    } else {
      right.append(div('tier t3', 'MAX'));
    }
    card.append(left, right, div('d', b.blurb), div('eff', effectText(id, lvl)));
    body.append(card);
  }
  scr.append(body);
  return scr;
}

export function cardsScreen(ctx: ScreenCtx, a: { back(): void; buy(id: CardId): void }): HTMLElement {
  const s = ctx.save;
  const scr = div('screen');
  scr.append(div('topbar', button('‹', 'iconbtn', () => (ctx.click(), a.back())), div('title', 'Cards'), div('sp'), resBar(s)));
  const body = div('scroll');
  body.append(div('note', `Barracks Lv${s.buildings.barracks}: Rare at Lv2, Epic at Lv3, Legendary at Lv4. Each tier boosts HP and attack.`));
  const grid = div('cards');
  for (const id of CARD_ORDER) {
    const tier = s.cards[id];
    const champ = isChampionCard(id);
    const name = champ ? (tier >= 3 ? CHAMPIONS[id].legendName : CHAMPIONS[id].name) : tier >= 3 ? MOBS[id].legendName : MOBS[id].name;
    const blurb = champ ? CHAMPIONS[id].ability : MOBS[id].blurb;
    const card = div('card panel' + (tier >= 3 ? ' tier3' : ''));
    card.append(div('nm', name), div('tier t' + tier, (TIER_NAMES[tier] ?? '') + ` · x${TIER_MUL[tier] ?? 1}`), div('d', blurb));
    const why = cardRefusal(s, id);
    if (tier < 3) {
      const next = tier + 1;
      const label = div('', `${TIER_NAMES[next] ?? ''} · `, coinIcon(true), ' ' + fmt(cardCost(id, next)));
      label.style.display = 'flex';
      label.style.alignItems = 'center';
      label.style.justifyContent = 'center';
      label.style.gap = '3px';
      const btn = button(label, 'btn', () => a.buy(id));
      btn.disabled = why !== null;
      card.append(btn);
      if (why) card.append(div('why', REFUSAL_TEXT[why]));
    } else {
      card.append(div('tier t3', 'MAXED'));
    }
    grid.append(card);
  }
  body.append(grid);
  scr.append(body);
  return scr;
}

export function pauseScreen(ctx: ScreenCtx, a: { resume(): void; retry(): void; quit(): void; rerender(): void }): HTMLElement {
  const p = div('pause');
  const box = div('box panel');
  box.append(
    el('b', 'glowtext', 'PAUSED'),
    button('Resume', 'btn yellow', a.resume),
    button('Retry', 'btn', a.retry),
    button('Quit to map', 'btn ghost', a.quit),
    button(ctx.muted ? 'Sound: off' : 'Sound: on', 'btn ghost', () => (ctx.toggleMute(), a.rerender())),
    button(ctx.lowFx ? 'Effects: low' : 'Effects: high', 'btn ghost', () => (ctx.toggleLowFx(), a.rerender())),
    div('keys', 'Hold / Space: fire · Drag / A D / ← →: move · Release with full meter: champion · Esc: pause · M: mute · F: effects'),
  );
  p.append(box);
  return p;
}
