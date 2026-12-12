import type { GateType } from '../../sim/gates';
import { type AudioEngine, midiHz } from './engine';

/*
 * Sound effects, synthesized on the fly: short oscillator and noise envelopes.
 * Busy sounds (fire, clash, coins) are rate-limited so a big crowd stays musical.
 */

export class Sfx {
  private last = new Map<string, number>();

  constructor(private readonly a: AudioEngine) {}

  private ok(key: string, gap: number): boolean {
    const ctx = this.a.ctx;
    if (!ctx || !this.a.sfx || this.a.isMuted) return false;
    const t = ctx.currentTime;
    const prev = this.last.get(key) ?? -1;
    if (t - prev < gap) return false;
    this.last.set(key, t);
    return true;
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, at = 0, attack = 0.004): void {
    const ctx = this.a.ctx;
    const out = this.a.sfx;
    if (!ctx || !out) return;
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, type: BiquadFilterType, f0: number, f1 = f0, q = 1, at = 0): void {
    const ctx = this.a.ctx;
    const out = this.a.sfx;
    const buf = this.a.noise;
    if (!ctx || !out || !buf) return;
    const t = ctx.currentTime + at;
    const s = ctx.createBufferSource();
    s.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(out);
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur + 0.02);
  }

  fire(giant: boolean): void {
    if (giant) {
      if (!this.ok('fire', 0.05)) return;
      this.tone('sine', 140, 45, 0.3, 0.5);
      this.noise(0.25, 0.25, 'lowpass', 900, 120);
      return;
    }
    if (!this.ok('fire', 0.07)) return;
    const p = 1 + (Math.random() - 0.5) * 0.12;
    this.tone('triangle', 720 * p, 260 * p, 0.07, 0.11);
  }

  gate(type: GateType, value: number): void {
    if (!this.ok('gate' + type, 0.075)) return;
    switch (type) {
      case 'mul': {
        const base = 72 + Math.min(12, value * 2);
        this.tone('square', midiHz(base), midiHz(base), 0.06, 0.05);
        this.tone('triangle', midiHz(base + 7), midiHz(base + 12), 0.1, 0.08, 0.04);
        break;
      }
      case 'add':
        this.tone('sine', midiHz(84), midiHz(88), 0.12, 0.09);
        break;
      case 'sub':
        this.tone('sawtooth', 300, 110, 0.14, 0.06);
        break;
      case 'div':
        this.tone('square', 220, 150, 0.12, 0.05);
        this.tone('square', 233, 140, 0.12, 0.03);
        break;
    }
  }

  pop(): void {
    if (!this.ok('pop', 0.05)) return;
    this.noise(0.06, 0.25, 'highpass', 2500, 5000);
    this.tone('sine', 900, 1800, 0.05, 0.08);
  }

  clash(big: boolean): void {
    if (!this.ok(big ? 'clashB' : 'clash', big ? 0.08 : 0.045)) return;
    this.tone('sine', big ? 160 : 230, big ? 50 : 90, big ? 0.16 : 0.07, big ? 0.32 : 0.12);
    this.noise(big ? 0.12 : 0.05, big ? 0.18 : 0.08, 'bandpass', 1400, 600, 0.8);
  }

  shrink(): void {
    if (!this.ok('shrink', 0.08)) return;
    this.tone('sine', 1200, 500, 0.12, 0.06);
  }

  towerHit(shield: boolean): void {
    if (!this.ok('tower', 0.07)) return;
    if (shield) {
      this.tone('sine', 1500, 900, 0.12, 0.08);
      this.noise(0.08, 0.06, 'highpass', 4000, 6000);
      return;
    }
    this.tone('square', 196, 150, 0.12, 0.08);
    this.tone('square', 207, 160, 0.12, 0.06);
    this.noise(0.1, 0.12, 'bandpass', 2400, 800, 2);
  }

  shieldBreak(): void {
    this.noise(0.6, 0.35, 'highpass', 6000, 1200, 0.7);
    for (let k = 0; k < 5; k++) this.tone('sine', 2400 - k * 300, 1600 - k * 200, 0.18, 0.06, k * 0.04);
  }

  breakerHit(): void {
    if (!this.ok('bhit', 0.06)) return;
    const p = 1 + (Math.random() - 0.5) * 0.2;
    this.tone('square', 520 * p, 340 * p, 0.05, 0.05);
    this.noise(0.05, 0.08, 'bandpass', 2600, 1400, 3);
  }

  breakerBreak(): void {
    this.noise(0.5, 0.35, 'lowpass', 3000, 200, 0.8);
    this.tone('sine', 150, 40, 0.4, 0.45);
    for (let k = 0; k < 4; k++) this.tone('square', midiHz(76 + k * 4), midiHz(76 + k * 4), 0.08, 0.04, 0.05 + k * 0.05);
  }

  breakerSpawn(): void {
    this.tone('sine', 300, 90, 0.25, 0.3);
    this.noise(0.18, 0.15, 'lowpass', 1200, 200);
  }

  danger(): void {
    if (!this.ok('danger', 0.6)) return;
    this.tone('square', 880, 880, 0.08, 0.06);
    this.tone('square', 660, 660, 0.08, 0.06, 0.1);
  }

  champion(): void {
    if (!this.ok('champ', 0.2)) return;
    this.noise(0.5, 0.2, 'bandpass', 300, 3000, 1.2);
    for (const n of [55, 62, 67, 74]) this.tone('sawtooth', midiHz(n), midiHz(n), 0.5, 0.06, 0.05, 0.02);
    this.tone('sine', 110, 40, 0.5, 0.4, 0.05);
  }

  ult(): void {
    this.noise(1.0, 0.3, 'bandpass', 200, 4000, 1.5);
    this.tone('sawtooth', 80, 640, 0.8, 0.08);
    this.tone('sine', 120, 30, 1.0, 0.6, 0.75);
    this.noise(0.8, 0.4, 'lowpass', 2000, 80, 0.7, 0.75);
  }

  zap(): void {
    if (!this.ok('zap', 0.1)) return;
    this.tone('sawtooth', 1800 + Math.random() * 600, 200, 0.12, 0.06);
    this.noise(0.1, 0.08, 'highpass', 3000, 5000);
  }

  shatter(): void {
    if (!this.ok('shatter', 0.05)) return;
    this.noise(0.12, 0.12, 'highpass', 5000, 9000, 1);
    this.tone('sine', 3000 + Math.random() * 1500, 2000, 0.08, 0.04);
  }

  coin(brick: boolean): void {
    if (!this.ok(brick ? 'brick' : 'coin', 0.035)) return;
    if (brick) {
      this.tone('triangle', 420, 380, 0.07, 0.12);
      return;
    }
    const up = Math.random() < 0.5 ? 0 : 2;
    this.tone('square', midiHz(88 + up), midiHz(88 + up), 0.05, 0.035);
    this.tone('square', midiHz(95 + up), midiHz(95 + up), 0.12, 0.035, 0.05);
  }

  spawn(): void {
    if (!this.ok('spawn', 0.25)) return;
    this.tone('sawtooth', 90, 60, 0.25, 0.06);
  }

  win(): void {
    const notes = [72, 76, 79, 84, 79, 84, 88];
    notes.forEach((n, i) => {
      this.tone('square', midiHz(n), midiHz(n), 0.16, 0.06, i * 0.1);
      this.tone('triangle', midiHz(n - 12), midiHz(n - 12), 0.2, 0.08, i * 0.1);
    });
    this.noise(1.2, 0.3, 'lowpass', 3000, 100, 0.7);
    this.tone('sine', 90, 30, 0.8, 0.5);
  }

  lose(): void {
    const notes = [67, 63, 60, 55];
    notes.forEach((n, i) => this.tone('sawtooth', midiHz(n), midiHz(n - 1), 0.32, 0.07, i * 0.22));
    this.tone('sine', 110, 35, 1.2, 0.4, 0.8);
  }

  click(): void {
    if (!this.ok('click', 0.03)) return;
    this.tone('triangle', 1200, 900, 0.04, 0.06);
  }

  buy(): void {
    this.tone('square', midiHz(84), midiHz(84), 0.06, 0.05);
    this.tone('square', midiHz(91), midiHz(91), 0.14, 0.05, 0.06);
    this.tone('triangle', midiHz(96), midiHz(96), 0.2, 0.06, 0.12);
  }

  star(i: number): void {
    this.tone('triangle', midiHz(79 + i * 5), midiHz(79 + i * 5), 0.25, 0.1);
    this.tone('sine', midiHz(91 + i * 5), midiHz(91 + i * 5), 0.3, 0.05, 0.02);
  }
}
