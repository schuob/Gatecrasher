/*
 * Gate math, kept pure so it is easy to test.
 *
 * - mul (xN): every passing unit becomes N. Clones remember the gate and can't retrigger it.
 * - add (+N): a pool of N bonus units, one per passing unit until empty; then it greys out.
 * - sub (-N): absorbs the next N units, then greys out.
 * - div (/N): only every Nth unit passes.
 */

export type GateType = 'mul' | 'add' | 'sub' | 'div';

export interface GateRuntime {
  type: GateType;
  value: number;
  /** Units left in an add/sub pool. */
  pool: number;
  /** Units counted through a div gate so far. */
  counter: number;
  /** False once an add/sub pool is empty (greyed out). */
  active: boolean;
}

export interface GatePass {
  /** Units of the group that continue. */
  pass: number;
  /** New units created (clones). */
  extra: number;
  /** An Iron Knight used its one-time minus-gate immunity. */
  usedIgnore: boolean;
}

export function newGate(type: GateType, value: number): GateRuntime {
  const v = Math.max(1, Math.floor(value));
  return { type, value: v, pool: type === 'add' || type === 'sub' ? v : 0, counter: 0, active: true };
}

/**
 * A group of `count` identical units crosses the gate. Mutates the gate (pool, counter)
 * and returns how many continue and how many clones appear.
 */
export function passGate(g: GateRuntime, count: number, ignoreMinus = false): GatePass {
  const n = Math.max(0, Math.floor(count));
  if (!g.active || n === 0) return { pass: n, extra: 0, usedIgnore: false };
  switch (g.type) {
    case 'mul':
      return { pass: n, extra: n * (g.value - 1), usedIgnore: false };
    case 'add': {
      const bonus = Math.min(g.pool, n);
      g.pool -= bonus;
      if (g.pool <= 0) g.active = false;
      return { pass: n, extra: bonus, usedIgnore: false };
    }
    case 'sub': {
      if (ignoreMinus) return { pass: n, extra: 0, usedIgnore: true };
      const eaten = Math.min(g.pool, n);
      g.pool -= eaten;
      if (g.pool <= 0) g.active = false;
      return { pass: n - eaten, extra: 0, usedIgnore: false };
    }
    case 'div': {
      const before = g.counter;
      g.counter += n;
      const pass = Math.floor(g.counter / g.value) - Math.floor(before / g.value);
      return { pass, extra: 0, usedIgnore: false };
    }
  }
}

/** Label shown on the gate: x3, +12 (remaining pool), -8, /2 (a slash reads better than ÷ at small sizes). */
export function gateLabel(g: GateRuntime): string {
  switch (g.type) {
    case 'mul':
      return 'x' + g.value;
    case 'add':
      return '+' + g.pool;
    case 'sub':
      return '-' + g.pool;
    case 'div':
      return '/' + g.value;
  }
}

/** Good gates are cyan/blue, bad ones red. */
export function gateIsGood(type: GateType): boolean {
  return type === 'mul' || type === 'add';
}
