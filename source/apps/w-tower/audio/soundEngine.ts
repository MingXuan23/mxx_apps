/**
 * Procedural Web Audio API synthesizer for W Tower (100% offline, 0 KB binary overhead).
 * Supports tactile clicks, ascending pentatonic merge chimes, combo escalation, elemental spell SFX,
 * boss entrance roar, and an adaptive normal / Boss chiptune loop.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private sfxEnabled = true;
  private bgmEnabled = true;
  private bgmTimer: number | null = null;
  private bgmMode: 'normal' | 'boss' = 'normal';
  private step = 0;

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    this.ensureBgmLoop();
  }

  setConfig(sfxEnabled: boolean, bgmEnabled: boolean): void {
    this.sfxEnabled = sfxEnabled;
    this.bgmEnabled = bgmEnabled;
    if (!bgmEnabled) this.stopBgm();
    else if (this.ctx) this.ensureBgmLoop();
  }

  setBgmMode(mode: 'normal' | 'boss'): void {
    this.bgmMode = mode;
  }

  play(sfx: string): void {
    if (!this.sfxEnabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    switch (sfx) {
      case 'hex-rotate':
        this.tone(360, 520, 0.075, 'triangle', 0.08, now);
        break;
      case 'stone-slide':
        this.tone(320, 480, 0.11, 'sine', 0.07, now);
        break;
      case 'stone-fuse':
        this.tone(180, 90, 0.14, 'triangle', 0.12, now);
        this.tone(440, 880, 0.2, 'sine', 0.1, now + 0.02);
        this.tone(660, 1320, 0.18, 'triangle', 0.06, now + 0.06);
        break;
      case 'sunlight-pop':
        this.tone(520, 740, 0.08, 'sine', 0.06, now);
        break;
      case 'sunlight-fly':
        this.tone(523.25, 1046.5, 0.16, 'triangle', 0.08, now);
        break;
      case 'sunlight-land':
        this.tone(783.99, 1046.5, 0.09, 'sine', 0.1, now);
        break;
      case 'challenge-done':
        this.tone(523.25, 523.25, 0.1, 'triangle', 0.12, now);
        this.tone(659.25, 659.25, 0.1, 'triangle', 0.12, now + 0.08);
        this.tone(1046.5, 1174.66, 0.24, 'sine', 0.13, now + 0.16);
        break;
      case 'hex-compact':
        this.tone(300, 380, 0.07, 'sine', 0.07, now);
        break;
      case 'merge':
        this.tone(523.25, 523.25, 0.09, 'triangle', 0.12, now);
        this.tone(659.25, 659.25, 0.1, 'triangle', 0.11, now + 0.05);
        this.tone(783.99, 1046.5, 0.16, 'triangle', 0.12, now + 0.11);
        break;
      case 'swap':
        this.tone(260, 480, 0.08, 'square', 0.06, now);
        break;
      case 'blocked':
        this.tone(180, 120, 0.12, 'sawtooth', 0.08, now);
        break;
      case 'stone-refill':
        this.tone(440, 660, 0.06, 'sine', 0.08, now);
        break;
      case 'stone-collect':
        this.tone(660, 990, 0.12, 'triangle', 0.11, now);
        break;
      case 'stone-decay':
        this.tone(240, 95, 0.14, 'sawtooth', 0.06, now);
        break;
      case 'orb-spawn':
        this.tone(587, 880, 0.14, 'sine', 0.09, now);
        break;
      case 'fire':
        this.tone(220, 75, 0.18, 'sawtooth', 0.1, now);
        break;
      case 'ice':
        this.tone(1200, 640, 0.12, 'sine', 0.08, now);
        break;
      case 'electric':
        this.tone(920, 180, 0.1, 'sawtooth', 0.08, now);
        break;
      case 'void':
        this.tone(130, 55, 0.25, 'square', 0.09, now);
        break;
      case 'time':
        this.tone(880, 440, 0.18, 'triangle', 0.09, now);
        this.tone(440, 1175, 0.2, 'triangle', 0.08, now + 0.09);
        break;
      case 'earth':
        this.tone(120, 48, 0.22, 'triangle', 0.14, now);
        break;
      case 'soul':
        this.tone(330, 495, 0.22, 'sine', 0.09, now);
        break;
      case 'book':
        this.tone(523.25, 783.99, 0.12, 'triangle', 0.12, now);
        this.tone(659.25, 1046.5, 0.16, 'triangle', 0.12, now + 0.08);
        this.tone(1046.5, 1318.5, 0.24, 'sine', 0.12, now + 0.16);
        break;
      case 'boss-roar':
        this.tone(95, 42, 0.55, 'sawtooth', 0.14, now);
        this.tone(142, 58, 0.5, 'square', 0.09, now + 0.08);
        break;
      case 'capstone':
        this.tone(261.6, 523.25, 0.25, 'sawtooth', 0.12, now);
        this.tone(523.25, 1046.5, 0.35, 'triangle', 0.13, now + 0.1);
        break;
      default:
        break;
    }
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    startTime: number,
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startTime + dur);
    }
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(vol, startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  private ensureBgmLoop(): void {
    if (!this.bgmEnabled || this.bgmTimer !== null || typeof window === 'undefined') return;
    const normalNotes = [220, 261.63, 329.63, 293.66, 220, 329.63, 392, 329.63];
    const bossNotes = [164.81, 174.61, 220, 155.56, 164.81, 246.94, 220, 146.83];

    this.bgmTimer = window.setInterval(() => {
      if (!this.bgmEnabled || !this.ctx || this.ctx.state !== 'running') return;
      const notes = this.bgmMode === 'boss' ? bossNotes : normalNotes;
      const f = notes[this.step % notes.length];
      this.tone(
        f,
        f,
        this.bgmMode === 'boss' ? 0.14 : 0.22,
        this.bgmMode === 'boss' ? 'sawtooth' : 'triangle',
        this.bgmMode === 'boss' ? 0.028 : 0.02,
        this.ctx.currentTime,
      );
      this.step += 1;
    }, 340);
  }

  stopBgm(): void {
    if (this.bgmTimer !== null) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }
}

export const soundEngine = new SoundEngine();
