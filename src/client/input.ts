import type { BattleInput } from '../sim/battle';
import { HALF_W } from '../sim/config';
import type { Stage } from './render/stage';

/**
 * Pointer, touch and keyboard controls. Hold anywhere on the arena to fire and
 * drag to slide the cannon; A/D or the arrows move it and Space fires.
 */
export class Input {
  private pointerDown = false;
  private pointerId = -1;
  private keys = new Set<string>();
  private aim = 0;
  /** True once the player has fired (hides the tutorial hint). */
  used = false;
  enabled = false;

  constructor(
    private readonly stage: Stage,
    surface: HTMLElement,
  ) {
    surface.addEventListener('pointerdown', (e) => {
      if (!this.enabled || this.pointerDown) return;
      this.pointerDown = true;
      this.pointerId = e.pointerId;
      surface.setPointerCapture(e.pointerId);
      this.aimAt(e.clientX);
      this.used = true;
      e.preventDefault();
    });
    surface.addEventListener('pointermove', (e) => {
      if (this.pointerDown && e.pointerId === this.pointerId) this.aimAt(e.clientX);
    });
    const up = (e: PointerEvent): void => {
      if (e.pointerId !== this.pointerId) return;
      this.pointerDown = false;
      this.pointerId = -1;
    };
    surface.addEventListener('pointerup', up);
    surface.addEventListener('pointercancel', up);
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      const k = e.code;
      if (k === 'Space' || k.startsWith('Arrow')) e.preventDefault();
      this.keys.add(k);
      if (k === 'Space') this.used = true;
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.pointerDown = false;
    });
  }

  private aimAt(clientX: number): void {
    const r = this.stage.el.getBoundingClientRect();
    this.aim = Math.max(-HALF_W, Math.min(HALF_W, this.stage.aimFromPixel(clientX - r.left)));
  }

  reset(x = 0): void {
    this.aim = x;
    this.pointerDown = false;
    this.used = false;
  }

  /** Current controls; keyboard movement is integrated over dt. */
  read(dt: number): BattleInput {
    let dir = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) dir -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) dir += 1;
    if (dir !== 0) this.aim = Math.max(-HALF_W, Math.min(HALF_W, this.aim + dir * 9 * dt));
    return { fire: this.enabled && (this.pointerDown || this.keys.has('Space')), aimX: this.aim };
  }
}
