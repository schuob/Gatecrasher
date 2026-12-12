/*
 * Struct-of-arrays unit storage. Every live unit sits in [0, n); dead units are
 * flagged during a tick and swap-removed in compact(). A unit may stand for a
 * stack of `count` identical members (soft cap), the front one having `hp` left.
 */

import { MAX_UNITS } from './config';

export const F_GIANT = 1;
export const F_CHAMP = 2;
export const F_MINI = 4;
export const F_FLY = 8;
/** Iron Knight: still has its one-time minus-gate immunity. */
export const F_IGNORE = 16;
/** Chilled by Frostmane (or frozen): shatters in one hit. */
export const F_CHILL = 32;
export const F_KNOCK = 64;
/** Gates apply even though it's a champion (Echo Prime). */
export const F_GATES = 128;
export const F_DEAD = 256;
export const F_LEGEND = 512;

export const SIDE_BLUE = 0;
export const SIDE_RED = 1;

export class Units {
  n = 0;
  readonly x = new Float32Array(MAX_UNITS);
  readonly y = new Float32Array(MAX_UNITS);
  /** Position at the start of the tick (for crossing tests and render smoothing). */
  readonly px = new Float32Array(MAX_UNITS);
  readonly py = new Float32Array(MAX_UNITS);
  readonly vx = new Float32Array(MAX_UNITS);
  /** Front member's remaining HP. */
  readonly hp = new Float32Array(MAX_UNITS);
  readonly maxHp = new Float32Array(MAX_UNITS);
  readonly atk = new Float32Array(MAX_UNITS);
  readonly speed = new Float32Array(MAX_UNITS);
  readonly radius = new Float32Array(MAX_UNITS);
  /** Render scale (giants > 1, minis < 1). */
  readonly size = new Float32Array(MAX_UNITS);
  readonly count = new Int32Array(MAX_UNITS);
  readonly side = new Uint8Array(MAX_UNITS);
  readonly kind = new Uint8Array(MAX_UNITS);
  readonly tier = new Uint8Array(MAX_UNITS);
  readonly flags = new Uint16Array(MAX_UNITS);
  /** Bit g set once the unit has passed gate g. */
  readonly gates = new Uint32Array(MAX_UNITS);
  /** Slow (chill) timer, freeze timer (s). */
  readonly slow = new Float32Array(MAX_UNITS);
  readonly freeze = new Float32Array(MAX_UNITS);
  /** Champion ability cooldown. */
  readonly abil = new Float32Array(MAX_UNITS);
  /** Walk-cycle phase for rendering. */
  readonly seed = new Float32Array(MAX_UNITS);

  /** Total HP of the whole stack. */
  total(i: number): number {
    const c = this.count[i] ?? 0;
    if (c <= 0) return 0;
    return (c - 1) * (this.maxHp[i] ?? 0) + (this.hp[i] ?? 0);
  }

  /** Removes `d` HP from the stack. Returns true if it died. */
  damage(i: number, d: number): boolean {
    const t = this.total(i) - d;
    if (t <= 1e-4) {
      this.kill(i);
      return true;
    }
    const m = this.maxHp[i] ?? 1;
    const c = Math.ceil(t / m - 1e-6);
    this.count[i] = c;
    this.hp[i] = t - (c - 1) * m;
    return false;
  }

  kill(i: number): void {
    this.count[i] = 0;
    this.flags[i] = (this.flags[i] ?? 0) | F_DEAD;
  }

  alive(i: number): boolean {
    return ((this.flags[i] ?? F_DEAD) & F_DEAD) === 0;
  }

  /** Copies every field of unit `from` into slot `to`. */
  copy(from: number, to: number): void {
    this.x[to] = this.x[from] ?? 0;
    this.y[to] = this.y[from] ?? 0;
    this.px[to] = this.px[from] ?? 0;
    this.py[to] = this.py[from] ?? 0;
    this.vx[to] = this.vx[from] ?? 0;
    this.hp[to] = this.hp[from] ?? 0;
    this.maxHp[to] = this.maxHp[from] ?? 0;
    this.atk[to] = this.atk[from] ?? 0;
    this.speed[to] = this.speed[from] ?? 0;
    this.radius[to] = this.radius[from] ?? 0;
    this.size[to] = this.size[from] ?? 0;
    this.count[to] = this.count[from] ?? 0;
    this.side[to] = this.side[from] ?? 0;
    this.kind[to] = this.kind[from] ?? 0;
    this.tier[to] = this.tier[from] ?? 0;
    this.flags[to] = this.flags[from] ?? 0;
    this.gates[to] = this.gates[from] ?? 0;
    this.slow[to] = this.slow[from] ?? 0;
    this.freeze[to] = this.freeze[from] ?? 0;
    this.abil[to] = this.abil[from] ?? 0;
    this.seed[to] = this.seed[from] ?? 0;
  }

  /** Swap-removes dead units. */
  compact(): void {
    let i = 0;
    while (i < this.n) {
      if (this.alive(i)) {
        i++;
        continue;
      }
      this.n--;
      if (i !== this.n) this.copy(this.n, i);
    }
  }
}

/** Uniform grid over the lane for neighbour queries (counting sort, rebuilt per tick). */
export class Grid {
  readonly cols: number;
  readonly rows: number;
  readonly start: Int32Array;
  readonly items = new Int32Array(MAX_UNITS);
  private readonly fill: Int32Array;

  constructor(
    readonly cell: number,
    readonly halfW: number,
    readonly len: number,
  ) {
    this.cols = Math.ceil((halfW * 2) / cell) + 1;
    this.rows = Math.ceil(len / cell) + 2;
    this.start = new Int32Array(this.cols * this.rows + 1);
    this.fill = new Int32Array(this.cols * this.rows);
  }

  cx(x: number): number {
    return Math.max(0, Math.min(this.cols - 1, Math.floor((x + this.halfW) / this.cell)));
  }

  cy(y: number): number {
    return Math.max(0, Math.min(this.rows - 1, Math.floor((y + this.cell) / this.cell)));
  }

  /** Indexes every live unit of `side`. */
  build(u: Units, side: number): void {
    const cells = this.cols * this.rows;
    this.start.fill(0);
    for (let i = 0; i < u.n; i++) {
      if (u.side[i] !== side || !u.alive(i)) continue;
      const c = this.cy(u.y[i] ?? 0) * this.cols + this.cx(u.x[i] ?? 0);
      this.start[c + 1] = (this.start[c + 1] ?? 0) + 1;
    }
    for (let c = 0; c < cells; c++) this.start[c + 1] = (this.start[c + 1] ?? 0) + (this.start[c] ?? 0);
    this.fill.set(this.start.subarray(0, cells));
    for (let i = 0; i < u.n; i++) {
      if (u.side[i] !== side || !u.alive(i)) continue;
      const c = this.cy(u.y[i] ?? 0) * this.cols + this.cx(u.x[i] ?? 0);
      const at = this.fill[c] ?? 0;
      this.items[at] = i;
      this.fill[c] = at + 1;
    }
  }
}
