import { type AudioEngine, midiHz } from './engine';

/*
 * Gatecrasher's synthwave, composed in code: a 16th-note step sequencer playing
 * a kick, snare, hats, a pumping saw bass, a delayed arpeggio, pads and a lead.
 * One theme for the menus and one per world. Switching crossfades.
 */

export type TrackName = 'menu' | 'meadow' | 'canyon' | 'fortress' | 'none';

interface Track {
  bpm: number;
  root: number;
  /** Chord tones (semitones above root) per bar, four bars. */
  chords: number[][];
  /** 16 steps: x = root, o = octave, 5 = fifth, - = rest. */
  bass: string;
  /** Chord tone index per step (-1 rest). */
  arp: number[];
  arpOct: number;
  kick: string;
  snare: string;
  hat: string;
  /** 64-step lead over the four bars (semitones above root + 24, null rest). */
  lead: (number | null)[] | null;
  padLevel: number;
}

const _ = null;

const TRACKS: Record<Exclude<TrackName, 'none'>, Track> = {
  menu: {
    bpm: 92,
    root: 45,
    chords: [[0, 3, 7, 10], [8, 12, 15, 19], [3, 7, 10, 14], [10, 14, 17, 21]],
    bass: 'x-------x---o---',
    arp: [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1, 0, 2, 3, 1],
    arpOct: 1,
    kick: 'x-------x-------',
    snare: '----------------',
    hat: '--x---x---x---x-',
    lead: null,
    padLevel: 0.11,
  },
  meadow: {
    bpm: 110,
    root: 53,
    chords: [[0, 4, 7, 11], [7, 11, 14, 19], [9, 12, 16, 19], [5, 9, 12, 16]],
    bass: 'x-xox-xox-xox-xo',
    arp: [0, 1, 2, 3, 0, 1, 2, 3, 1, 2, 3, 2, 0, 1, 2, 1],
    arpOct: 1,
    kick: 'x---x---x---x---',
    snare: '----x-------x---',
    hat: '--x---x---x---xx',
    lead: [12, _, _, 14, 16, _, 19, _, 16, _, 14, _, 12, _, _, _, 14, _, _, 16, 19, _, 21, _, 19, _, 16, _, 14, _, _, _, 16, _, _, 19, 21, _, 24, _, 21, _, 19, _, 16, _, _, _, 17, _, 16, _, 14, _, 12, _, 14, _, _, _, 12, _, _, _],
    padLevel: 0.07,
  },
  canyon: {
    bpm: 118,
    root: 50,
    chords: [[0, 3, 7, 12], [8, 12, 15, 20], [3, 7, 10, 15], [10, 14, 17, 22]],
    bass: 'xxoxxxoxxxoxxxox',
    arp: [0, 2, 1, 3, 0, 2, 1, 3, 0, 2, 1, 3, 2, 1, 0, 1],
    arpOct: 1,
    kick: 'x---x---x---x--x',
    snare: '----x-------x---',
    hat: 'x-x-x-x-x-x-x-xx',
    lead: [12, _, 15, _, 19, _, 17, 15, _, _, 12, _, 10, _, 12, _, 15, _, 20, _, 19, _, 17, _, 15, _, _, _, 12, _, _, _, 15, _, 19, _, 22, _, 20, 19, _, _, 17, _, 15, _, 17, _, 19, _, _, 17, 15, _, 14, _, 12, _, _, _, _, _, _, _],
    padLevel: 0.06,
  },
  fortress: {
    bpm: 126,
    root: 48,
    chords: [[0, 3, 7, 12], [5, 8, 12, 17], [8, 12, 15, 20], [7, 11, 14, 19]],
    bass: 'x-xxx-xxx-xxx-xo',
    arp: [0, 1, 2, 3, 2, 1, 0, 1, 3, 2, 1, 0, 1, 2, 3, 2],
    arpOct: 1,
    kick: 'x---x---x---x---',
    snare: '----x-------x-x-',
    hat: 'xxx-xxx-xxx-xxxx',
    lead: [12, _, _, 15, _, _, 19, _, 20, _, 19, _, 15, _, _, _, 17, _, _, 20, _, _, 24, _, 23, _, 20, _, 17, _, _, _, 20, _, _, 24, _, _, 27, _, 26, _, 24, _, 20, _, _, _, 19, _, 23, _, 26, _, 23, _, 19, _, _, _, 14, _, _, _],
    padLevel: 0.06,
  },
};

const LOOKAHEAD = 0.14;

export class Music {
  private current: TrackName = 'none';
  private bus: GainNode | null = null;
  private delay: DelayNode | null = null;
  private step = 0;
  private nextTime = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private pending: TrackName = 'none';

  constructor(private readonly a: AudioEngine) {
    a.onReady(() => this.apply(this.pending));
  }

  play(name: TrackName): void {
    this.pending = name;
    if (!this.a.ctx) return;
    if (name === this.current) return;
    this.apply(name);
  }

  private apply(name: TrackName): void {
    const ctx = this.a.ctx;
    const out = this.a.music;
    if (!ctx || !out) return;
    if (name === this.current && this.bus) return;
    // Fade out the old track.
    if (this.bus) {
      const old = this.bus;
      const t = ctx.currentTime;
      old.gain.cancelScheduledValues(t);
      old.gain.setValueAtTime(old.gain.value, t);
      old.gain.linearRampToValueAtTime(0.0001, t + 0.8);
      setTimeout(() => old.disconnect(), 1200);
      this.bus = null;
    }
    this.current = name;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (name === 'none') return;
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.0001, ctx.currentTime);
    bus.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.9);
    bus.connect(out);
    this.bus = bus;
    const tr = TRACKS[name];
    const delay = ctx.createDelay(1);
    delay.delayTime.value = (60 / tr.bpm) * 0.75;
    const fb = ctx.createGain();
    fb.gain.value = 0.35;
    const wet = ctx.createGain();
    wet.gain.value = 0.4;
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(wet);
    wet.connect(bus);
    this.delay = delay;
    this.step = 0;
    this.nextTime = ctx.currentTime + 0.05;
    this.timer = setInterval(() => this.schedule(), 30);
  }

  private schedule(): void {
    const ctx = this.a.ctx;
    if (!ctx || this.current === 'none' || !this.bus) return;
    const tr = TRACKS[this.current];
    const stepDur = 60 / tr.bpm / 4;
    // After a long stall (hidden tab), skip ahead instead of bursting.
    if (this.nextTime < ctx.currentTime - 0.3) this.nextTime = ctx.currentTime + 0.02;
    while (this.nextTime < ctx.currentTime + LOOKAHEAD) {
      this.playStep(tr, this.step, this.nextTime, stepDur);
      this.step++;
      this.nextTime += stepDur;
    }
  }

  private playStep(tr: Track, s: number, t: number, sd: number): void {
    const bus = this.bus;
    if (!bus) return;
    const i = s % 16;
    const bar = Math.floor(s / 16) % 4;
    const chord = tr.chords[bar] ?? [0, 4, 7];
    const intro = s < 32;
    if (tr.kick[i] === 'x') this.kick(t, bus);
    if (!intro && tr.snare[i] === 'x') this.snare(t, bus);
    if (tr.hat[i] === 'x') this.hat(t, bus, i % 4 === 2 ? 0.07 : 0.04);
    const b = tr.bass[i];
    if (b && b !== '-') {
      const off = b === 'o' ? 12 : b === '5' ? 7 : 0;
      this.bass(t, bus, midiHz(tr.root - 12 + (chord[0] ?? 0) + off), sd * 0.9);
    }
    const ai = tr.arp[i] ?? -1;
    if (ai >= 0) {
      const n = tr.root + 12 * tr.arpOct + (chord[ai % chord.length] ?? 0);
      this.pluck(t, bus, midiHz(n), sd);
    }
    if (i === 0) this.pad(t, bus, chord.map((c) => midiHz(tr.root + c)), sd * 16, tr.padLevel);
    if (tr.lead && !intro && Math.floor(s / 64) % 2 === 1) {
      const ln = tr.lead[s % 64];
      if (ln !== null && ln !== undefined) this.lead(t, bus, midiHz(tr.root + 12 + ln), sd * 1.8);
    }
  }

  private env(t: number, peak: number, attack: number, decay: number, out: AudioNode): GainNode {
    const ctx = this.a.ctx;
    if (!ctx) throw new Error('no audio');
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(out);
    return g;
  }

  private osc(type: OscillatorType, f: number, t: number, dur: number, out: AudioNode, detune = 0): OscillatorNode {
    const ctx = this.a.ctx;
    if (!ctx) throw new Error('no audio');
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.detune.value = detune;
    o.connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }

  private kick(t: number, out: AudioNode): void {
    const g = this.env(t, 0.55, 0.002, 0.28, out);
    const o = this.osc('sine', 150, t, 0.3, g);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
  }

  private snare(t: number, out: AudioNode): void {
    const ctx = this.a.ctx;
    const buf = this.a.noise;
    if (!ctx || !buf) return;
    const g = this.env(t, 0.22, 0.002, 0.16, out);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1900;
    f.Q.value = 0.7;
    f.connect(g);
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.connect(f);
    s.start(t, Math.random());
    s.stop(t + 0.2);
    const g2 = this.env(t, 0.12, 0.002, 0.08, out);
    this.osc('triangle', 190, t, 0.1, g2);
    if (this.delay) g.connect(this.delay);
  }

  private hat(t: number, out: AudioNode, vol: number): void {
    const ctx = this.a.ctx;
    const buf = this.a.noise;
    if (!ctx || !buf) return;
    const g = this.env(t, vol, 0.001, 0.04, out);
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 8000;
    f.connect(g);
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.connect(f);
    s.start(t, Math.random());
    s.stop(t + 0.06);
  }

  private bass(t: number, out: AudioNode, f: number, dur: number): void {
    const ctx = this.a.ctx;
    if (!ctx) return;
    const g = this.env(t, 0.2, 0.004, dur, out);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 6;
    lp.frequency.setValueAtTime(1400, t);
    lp.frequency.exponentialRampToValueAtTime(220, t + dur);
    lp.connect(g);
    this.osc('sawtooth', f, t, dur, lp);
    this.osc('square', f / 2, t, dur, lp, 4);
  }

  private pluck(t: number, out: AudioNode, f: number, dur: number): void {
    const ctx = this.a.ctx;
    if (!ctx) return;
    const g = this.env(t, 0.06, 0.003, dur * 1.6, out);
    if (this.delay) g.connect(this.delay);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3800, t);
    lp.frequency.exponentialRampToValueAtTime(900, t + dur * 1.5);
    lp.connect(g);
    this.osc('square', f, t, dur * 1.6, lp);
    this.osc('sawtooth', f * 2, t, dur * 1.6, lp, 6);
  }

  private pad(t: number, out: AudioNode, notes: number[], dur: number, level: number): void {
    const ctx = this.a.ctx;
    if (!ctx) return;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(level / notes.length, t + dur * 0.3);
    g.gain.setValueAtTime(level / notes.length, t + dur * 0.8);
    g.gain.linearRampToValueAtTime(0.0001, t + dur * 1.05);
    g.connect(out);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, t);
    lp.frequency.linearRampToValueAtTime(1800, t + dur * 0.5);
    lp.frequency.linearRampToValueAtTime(900, t + dur);
    lp.connect(g);
    for (const n of notes) {
      this.osc('sawtooth', n, t, dur * 1.05, lp, -8);
      this.osc('sawtooth', n, t, dur * 1.05, lp, 8);
    }
  }

  private lead(t: number, out: AudioNode, f: number, dur: number): void {
    const ctx = this.a.ctx;
    if (!ctx) return;
    const g = this.env(t, 0.05, 0.01, dur, out);
    if (this.delay) g.connect(this.delay);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600;
    lp.connect(g);
    const o = this.osc('sawtooth', f, t, dur, lp, 5);
    const o2 = this.osc('square', f, t, dur, lp, -5);
    // Gentle vibrato.
    const lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    lfo.frequency.value = 5.5;
    lg.gain.value = 6;
    lfo.connect(lg);
    lg.connect(o.detune);
    lg.connect(o2.detune);
    lfo.start(t);
    lfo.stop(t + dur + 0.05);
  }
}
