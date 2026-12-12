import type { Battle } from '../../sim/battle';
import { CHAMPIONS } from '../../sim/config';
import type { Stage } from '../render/stage';
import { button, div, el, fmt } from './dom';

/** The in-battle overlay: tower HP, crowd count, champion and ultimate meters, banners. */
export class BattleHud {
  readonly root = div('hud');
  private readonly towerFill = div('fill');
  private readonly shieldFill = div('shield');
  private readonly towerNum = el('span', '', '');
  private readonly levelName = el('span', '', '');
  private readonly crowd = div('crowd');
  private readonly meters = div('meters');
  private readonly champMeter = div('meter panel');
  private readonly champFill = div('fill');
  private readonly champLabel = el('span');
  private readonly champState = el('span');
  private readonly ultMeter = div('meter panel ult');
  private readonly ultFill = div('fill');
  private readonly toast = div('toast panel');
  private readonly banner = div('banner glowtext');
  private readonly flash = div('flash');
  private readonly danger = div('dangerglow');
  private readonly hint = div('hint', 'Hold to fire · drag to aim');
  private readonly pt = { x: 0, y: 0 };
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(onPause: () => void) {
    const tower = div('towerbar panel');
    const row = div('row');
    row.append(this.levelName, this.towerNum);
    const bar = div('bar');
    bar.append(this.towerFill, this.shieldFill);
    tower.append(row, bar);
    const top = div('top');
    top.append(button('II', 'iconbtn', onPause), tower);
    const cbar = div('bar');
    cbar.append(this.champFill);
    const crow = div('row');
    crow.append(this.champLabel, this.champState);
    this.champMeter.append(crow, cbar);
    const ubar = div('bar');
    ubar.append(this.ultFill);
    const urow = div('row');
    urow.append(el('span', '', 'Ultimate'), el('span', '', 'auto'));
    this.ultMeter.append(urow, ubar);
    this.meters.append(this.champMeter, this.ultMeter);
    this.root.append(this.danger, this.flash, top, this.crowd, this.meters, this.toast, this.banner, this.hint);
  }

  start(b: Battle, levelLabel: string, tip: string, showHint: boolean): void {
    this.levelName.textContent = levelLabel;
    const champ = b.loadout.champion;
    this.champMeter.classList.toggle('hidden', !champ);
    this.ultMeter.classList.toggle('hidden', !champ || !b.mods.ultUnlocked);
    if (champ) this.champLabel.textContent = CHAMPIONS[champ].name;
    if (champ) this.ultMeter.querySelector('span')?.replaceChildren(CHAMPIONS[champ].ult);
    this.hint.classList.toggle('hidden', !showHint);
    this.banner.classList.remove('show');
    this.showToast(tip, 4500);
  }

  showToast(text: string, ms: number): void {
    this.toast.textContent = text;
    this.toast.style.opacity = '1';
    this.toast.classList.toggle('hidden', !text);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (this.toast.style.opacity = '0'), ms);
  }

  showBanner(text: string, color: string): void {
    this.banner.textContent = text;
    this.banner.style.color = color;
    this.banner.classList.remove('show');
    void this.banner.offsetWidth;
    this.banner.classList.add('show');
  }

  doFlash(color: string): void {
    this.flash.style.background = color;
    this.flash.classList.remove('go');
    void this.flash.offsetWidth;
    this.flash.classList.add('go');
  }

  hideHint(): void {
    this.hint.classList.add('hidden');
  }

  update(b: Battle, stage: Stage, heat: number): void {
    const tw = b.tower;
    this.towerFill.style.width = ((tw.hp / Math.max(1, tw.maxHp)) * 100).toFixed(1) + '%';
    this.shieldFill.style.width = tw.maxShield > 0 ? ((tw.shield / tw.maxShield) * 100).toFixed(1) + '%' : '0%';
    this.towerNum.textContent = fmt(tw.hp) + (tw.shield > 0 ? ' +' + fmt(tw.shield) + ' shield' : '');
    if (b.crowd > 0 && b.phase !== 'won') {
      stage.project(b.crowdX, 0.9, b.crowdY, this.pt);
      this.crowd.style.opacity = '1';
      const x = Math.max(40, Math.min(stage.width - 40, this.pt.x));
      const y = Math.max(90, Math.min(stage.height - 120, this.pt.y));
      this.crowd.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) translate(-50%, -100%)`;
      this.crowd.textContent = fmt(b.crowd);
    } else {
      this.crowd.style.opacity = '0';
    }
    if (b.loadout.champion) {
      const f = b.meter / b.meterMax;
      this.champFill.style.width = (f * 100).toFixed(1) + '%';
      const full = f >= 1 && b.phase === 'battle';
      this.champMeter.classList.toggle('full', full);
      this.champState.textContent = full ? 'Release!' : Math.floor(f * 100) + '%';
      this.ultFill.style.width = ((b.ult / b.ultMax) * 100).toFixed(1) + '%';
    }
    this.danger.style.opacity = (heat * 0.9).toFixed(2);
  }
}
