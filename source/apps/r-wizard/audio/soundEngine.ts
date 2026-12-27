export type ComboChordKind = '2-match' | '3-match' | 'ultra';

export type RWizardSoundKey =
  | 'place'
  | 'stack'
  | 'salvage'
  | 'reforge'
  | 'recharge'
  | 'slotTick'
  | 'slotLock'
  | 'comboChord'
  | 'fire'
  | 'ice'
  | 'electric'
  | 'earth'
  | 'general'
  | 'chaos'
  | 'shield'
  | 'hit'
  | 'crit'
  | 'bossCharge'
  | 'victory'
  | 'defeat'
  | 'drumTick'
  | 'anticipation'
  | 'drumSlam'
  | 'feverFanfare'
  | 'enemyLunge'
  | 'overloadFull'
  | 'specialReady'
  | 'autoArrange'
  | 'shopBuy'
  | 'dragPick'
  | 'fizzle';

/**
 * Pure procedural Web Audio synthesizer for R Wizard.
 * Zero external audio assets — 100% offline-first PWA compatible and guarded for jsdom/SSR.
 */
class RWizardSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      try {
        this.ctx = new AudioCtor();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.68;
        this.masterGain.connect(this.ctx.destination);
        this.createNoiseBuffer(this.ctx);
      } catch {
        return null;
      }
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext): void {
    const length = Math.max(1, Math.floor(ctx.sampleRate * 1.5));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  /** Lazily unlocks the AudioContext on the first user pointer gesture. */
  unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  /** Instantly mutes or unmutes the master bus. */
  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(muted ? 0 : 0.68, now);
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    delaySec = 0,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || this.muted) return;
    const t = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqStart), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + durationSec);
    gain.gain.setValueAtTime(Math.max(0.0001, volume), t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + durationSec);
    osc.connect(gain).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + durationSec + 0.02);
  }

  private playNoise(
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q: number,
    durationSec: number,
    volume: number,
    delaySec = 0,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const t = ctx.currentTime + delaySec;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(40, freqStart), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + durationSec);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.0001, volume), t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + durationSec);
    src.connect(filter).connect(gain).connect(this.masterGain);
    src.start(t);
    src.stop(t + durationSec + 0.03);
  }

  private canPlay(): boolean {
    if (this.muted) return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    return ctx.state === 'running';
  }

  playComboChord(kind: ComboChordKind): void {
    if (!this.canPlay()) return;
    switch (kind) {
      case '2-match':
        // Crisp resonant fifth (D4 + A4)
        this.playTone(293.66, 293.66, 0.34, 'triangle', 0.14, 0);
        this.playTone(440.0, 440.0, 0.38, 'sine', 0.14, 0.04);
        break;
      case '3-match':
        // Shimmering major triad + octave sparkle (D4 + F#4 + A4 + D5)
        this.playTone(293.66, 293.66, 0.44, 'triangle', 0.13, 0);
        this.playTone(369.99, 369.99, 0.44, 'triangle', 0.12, 0.045);
        this.playTone(440.0, 440.0, 0.48, 'sine', 0.13, 0.09);
        this.playTone(587.33, 587.33, 0.56, 'sine', 0.12, 0.135);
        break;
      case 'ultra':
        // Deep sub-bass drop + dramatic celestial chord
        this.playTone(130, 38, 0.62, 'sine', 0.28, 0);
        this.playTone(293.66, 293.66, 0.6, 'sawtooth', 0.08, 0.02);
        this.playTone(440.0, 440.0, 0.62, 'triangle', 0.12, 0.05);
        this.playTone(587.33, 587.33, 0.68, 'triangle', 0.12, 0.09);
        this.playTone(880.0, 880.0, 0.72, 'sine', 0.1, 0.14);
        this.playNoise('bandpass', 480, 2200, 1.4, 0.36, 0.12, 0.02);
        break;
    }
  }

  play(sound: RWizardSoundKey, comboKind?: ComboChordKind): void {
    if (sound === 'comboChord') {
      this.playComboChord(comboKind ?? '2-match');
      return;
    }
    this.playEffect(sound);
  }

  playEffect(sound: Exclude<RWizardSoundKey, 'comboChord'>): void {
    if (!this.canPlay()) return;

    switch (sound) {
      case 'place':
        // Soft stone click
        this.playTone(240, 95, 0.07, 'triangle', 0.16);
        this.playNoise('bandpass', 900, 420, 2.0, 0.04, 0.08);
        break;

      case 'stack':
        // Crystalline ascending chime
        this.playTone(659.25, 987.77, 0.22, 'sine', 0.13);
        this.playTone(987.77, 1318.51, 0.26, 'triangle', 0.11, 0.06);
        break;

      case 'salvage':
        // Crunch + coin clink
        this.playNoise('bandpass', 1200, 380, 1.5, 0.12, 0.15);
        this.playTone(1396.91, 1318.51, 0.16, 'sine', 0.1, 0.06);
        this.playTone(1760.0, 1661.22, 0.2, 'sine', 0.09, 0.12);
        break;

      case 'reforge':
        // Metallic anvil ring
        this.playTone(1180, 1140, 0.34, 'triangle', 0.16);
        this.playTone(2360, 2180, 0.28, 'sine', 0.1);
        this.playNoise('highpass', 2400, 1200, 1.8, 0.09, 0.14);
        this.playTone(590, 220, 0.14, 'square', 0.05);
        break;

      case 'recharge':
        // Rising harmonic hum sweep
        this.playTone(220, 660, 0.28, 'sine', 0.13);
        this.playTone(330, 990, 0.26, 'triangle', 0.09, 0.05);
        break;

      case 'slotTick':
        // Mechanical reel tick
        this.playTone(760, 420, 0.032, 'square', 0.045);
        break;

      case 'slotLock':
        // Crisp metallic latch
        this.playTone(520, 180, 0.06, 'triangle', 0.14);
        this.playTone(1040, 740, 0.08, 'square', 0.05, 0.025);
        break;

      case 'fire':
        // Whoosh + ember crackle
        this.playNoise('bandpass', 260, 1100, 0.9, 0.36, 0.2);
        this.playTone(165, 62, 0.28, 'sawtooth', 0.11);
        this.playNoise('highpass', 2600, 1400, 2.2, 0.14, 0.09, 0.08);
        break;

      case 'ice':
        // Crystalline glass shatter
        this.playNoise('highpass', 3200, 1600, 2.4, 0.22, 0.15);
        this.playTone(1567.98, 2093.0, 0.14, 'sine', 0.11);
        this.playTone(1174.66, 880.0, 0.2, 'triangle', 0.1, 0.04);
        this.playTone(2349.32, 1760.0, 0.16, 'sine', 0.08, 0.08);
        break;

      case 'electric':
        // High-voltage zap burst
        this.playNoise('highpass', 2800, 900, 1.8, 0.12, 0.18);
        this.playTone(1480, 180, 0.18, 'sawtooth', 0.13);
        this.playTone(880, 240, 0.12, 'square', 0.07, 0.05);
        this.playNoise('lowpass', 340, 110, 0.9, 0.26, 0.12, 0.06);
        break;

      case 'earth':
        // Heavy bass stone thud
        this.playTone(128, 34, 0.34, 'sine', 0.26);
        this.playTone(92, 42, 0.24, 'triangle', 0.18);
        this.playNoise('lowpass', 520, 95, 1.1, 0.24, 0.18);
        break;

      case 'general':
        // Clean arcane pulse
        this.playTone(440, 740, 0.2, 'sine', 0.12);
        this.playTone(660, 880, 0.22, 'triangle', 0.08, 0.04);
        break;

      case 'shield':
        // Runic barrier clang
        this.playTone(493.88, 659.25, 0.24, 'triangle', 0.14);
        this.playTone(987.77, 1318.51, 0.26, 'sine', 0.1, 0.03);
        this.playNoise('highpass', 1800, 900, 2.0, 0.08, 0.07);
        break;

      case 'hit':
        // Snappy impact punch
        this.playTone(190, 56, 0.12, 'triangle', 0.18);
        this.playNoise('bandpass', 720, 220, 1.2, 0.08, 0.12);
        break;

      case 'crit':
        // Sharp resonant burst + chime
        this.playTone(220, 48, 0.2, 'sawtooth', 0.18);
        this.playTone(880, 1320, 0.24, 'triangle', 0.14, 0.02);
        this.playNoise('highpass', 2200, 800, 1.6, 0.16, 0.16);
        break;

      case 'bossCharge':
        // Ominous pulsing sub drone
        this.playTone(72, 98, 0.55, 'sawtooth', 0.12);
        this.playTone(54, 48, 0.6, 'sine', 0.22);
        this.playNoise('lowpass', 300, 120, 1.8, 0.5, 0.1);
        break;

      case 'victory':
        // Bright heroic 4-note fanfare
        this.playTone(523.25, 523.25, 0.18, 'triangle', 0.14, 0);
        this.playTone(659.25, 659.25, 0.18, 'triangle', 0.14, 0.11);
        this.playTone(783.99, 783.99, 0.22, 'triangle', 0.15, 0.22);
        this.playTone(1046.5, 1046.5, 0.52, 'sine', 0.16, 0.34);
        break;

      case 'defeat':
        // Solemn descending minor cadence
        this.playTone(293.66, 277.18, 0.3, 'triangle', 0.14, 0);
        this.playTone(261.63, 246.94, 0.32, 'triangle', 0.13, 0.18);
        this.playTone(220.0, 164.81, 0.56, 'sine', 0.15, 0.36);
        break;

      case 'drumTick':
        // Rapid crisp physical drum tick
        this.playTone(940, 560, 0.028, 'triangle', 0.055);
        this.playNoise('bandpass', 2200, 1200, 2.2, 0.02, 0.04);
        break;

      case 'anticipation':
        // Rising-pitch tension shimmer for near-miss final drum
        this.playTone(440, 880, 0.42, 'sine', 0.11);
        this.playTone(554.37, 1108.73, 0.42, 'triangle', 0.08, 0.04);
        this.playNoise('bandpass', 800, 2800, 3.0, 0.4, 0.09);
        break;

      case 'drumSlam':
        // Punchy mechanical lock thud
        this.playTone(150, 46, 0.1, 'sine', 0.24);
        this.playTone(620, 260, 0.055, 'triangle', 0.11);
        this.playNoise('lowpass', 900, 220, 1.4, 0.06, 0.12);
        break;

      case 'feverFanfare':
        // Bright golden arpeggio fanfare
        this.playTone(587.33, 587.33, 0.16, 'triangle', 0.14, 0);
        this.playTone(739.99, 739.99, 0.16, 'triangle', 0.14, 0.08);
        this.playTone(880.0, 880.0, 0.18, 'triangle', 0.15, 0.16);
        this.playTone(1174.66, 1174.66, 0.36, 'sine', 0.16, 0.24);
        this.playTone(1479.98, 1479.98, 0.48, 'sine', 0.13, 0.32);
        this.playNoise('bandpass', 1200, 3200, 2.0, 0.3, 0.09, 0.06);
        break;

      case 'enemyLunge':
        // Low predatory attack whoosh
        this.playNoise('bandpass', 420, 130, 1.2, 0.24, 0.18);
        this.playTone(185, 72, 0.22, 'sawtooth', 0.09);
        break;

      case 'chaos':
        // Prismatic sub-bass tear + shimmering dissonant surge
        this.playTone(110, 32, 0.55, 'sawtooth', 0.2);
        this.playTone(392, 784, 0.35, 'triangle', 0.12, 0.04);
        this.playTone(554.37, 1108.73, 0.38, 'sine', 0.11, 0.08);
        this.playNoise('bandpass', 600, 3200, 1.6, 0.38, 0.14);
        break;

      case 'overloadFull':
        this.playTone(440, 880, 0.22, 'triangle', 0.15, 0);
        this.playTone(659.25, 1318.51, 0.28, 'sine', 0.14, 0.07);
        this.playTone(880, 1760, 0.38, 'triangle', 0.12, 0.14);
        break;

      case 'specialReady':
        this.playTone(523.25, 783.99, 0.26, 'sine', 0.14, 0);
        this.playTone(783.99, 1046.5, 0.36, 'triangle', 0.12, 0.08);
        break;

      case 'autoArrange':
        this.playTone(587.33, 880, 0.12, 'triangle', 0.12, 0);
        this.playTone(880, 1174.66, 0.16, 'sine', 0.1, 0.06);
        break;

      case 'shopBuy':
        this.playTone(880, 1318.51, 0.14, 'sine', 0.12, 0);
        this.playTone(1318.51, 1760, 0.18, 'triangle', 0.1, 0.06);
        break;

      case 'dragPick':
        this.playTone(340, 480, 0.06, 'triangle', 0.1);
        break;

      case 'fizzle':
        this.playTone(220, 95, 0.18, 'triangle', 0.09);
        break;
    }
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
    this.noiseBuffer = null;
  }
}

export const soundEngine = new RWizardSoundEngine();
