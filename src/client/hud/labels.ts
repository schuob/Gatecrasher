import { type Battle, MAX_ITEMS } from '../../sim/battle';
import { gateLabel } from '../../sim/gates';
import { BREAKER_H } from '../../sim/lanes';
import type { Stage } from '../render/stage';
import { div } from './dom';

/*
 * Big, high-contrast number plates for gates and breaker blocks, drawn as HTML
 * over the canvas (projected from the 3D positions each frame) so they stay crisp,
 * face the camera and don't bloom out. Sized from the on-screen lane width.
 */

interface Plate {
  el: HTMLDivElement;
  id: number;
  text: string;
  cls: string;
  size: number;
  shown: boolean;
}

function plate(root: HTMLElement): Plate {
  const el = div('glabel');
  el.style.display = 'none';
  root.append(el);
  return { el, id: 0, text: '', cls: '', size: 0, shown: false };
}

export class Labels {
  readonly root = div('labels');
  private readonly gates: Plate[] = [];
  private readonly blocks: Plate[] = [];
  private readonly a = { x: 0, y: 0 };
  private readonly b = { x: 0, y: 0 };

  constructor() {
    for (let i = 0; i < MAX_ITEMS; i++) this.gates.push(plate(this.root));
    for (let i = 0; i < 4; i++) this.blocks.push(plate(this.root));
  }

  update(bt: Battle | null, stage: Stage, alpha: number, visible: boolean): void {
    this.root.style.display = visible && bt ? '' : 'none';
    if (!visible || !bt) return;
    for (let s = 0; s < MAX_ITEMS; s++) {
      const p = this.gates[s];
      const it = bt.items[s];
      if (!p) continue;
      // Spent + and - gates grey out and lose their number.
      if (!it || !it.alive || !it.gate || (!it.gate.active && (it.gate.type === 'add' || it.gate.type === 'sub'))) {
        hide(p);
        continue;
      }
      const y = it.py + (it.y - it.py) * alpha;
      const fade = Math.min(1, (13.9 - y) * 2.5, (y - 1.6) * 3);
      if (fade <= 0.05) {
        hide(p);
        continue;
      }
      const g = it.gate;
      const text = gateLabel(g);
      const cls = 'glabel ' + (g.active ? g.type : 'off');
      this.place(p, stage, it.x, 1.78, y, 0.6, text, cls, fade, it.id);
    }
    const live = bt.breakers.filter((x) => x.alive);
    for (let k = 0; k < this.blocks.length; k++) {
      const p = this.blocks[k];
      const br = live[k];
      if (!p) continue;
      if (!br) {
        hide(p);
        continue;
      }
      this.place(p, stage, br.x, 0.48, br.y - BREAKER_H / 2, 0.72, String(Math.ceil(br.hp)), 'glabel block', 1, br.id);
    }
  }

  private place(p: Plate, stage: Stage, x: number, h: number, y: number, scale: number, text: string, cls: string, fade: number, id: number): void {
    stage.project(x, h, y, this.a);
    stage.project(x + 1, h, y, this.b);
    const pxPerUnit = Math.abs(this.b.x - this.a.x);
    const size = Math.round(Math.max(15, Math.min(46, pxPerUnit * scale)) * (0.6 + 0.4 * fade));
    if (!p.shown) {
      p.el.style.display = '';
      p.shown = true;
    }
    if (p.text !== text) {
      p.text = text;
      p.el.textContent = text;
    }
    if (p.cls !== cls) {
      p.cls = cls;
      p.el.className = cls;
    }
    if (p.id !== id) {
      p.id = id;
      p.el.classList.remove('pop');
    }
    if (Math.abs(p.size - size) >= 1) {
      p.size = size;
      p.el.style.fontSize = size + 'px';
    }
    p.el.style.opacity = fade.toFixed(2);
    p.el.style.transform = `translate3d(${this.a.x.toFixed(1)}px, ${this.a.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
  }
}

function hide(p: Plate): void {
  if (!p.shown) return;
  p.shown = false;
  p.el.style.display = 'none';
}
