import type { ControlState, EffectEventType } from '../types';

type SoundKey =
  | EffectEventType
  | 'slot-tick'
  | 'slot-reveal'
  | 'slot-collect'
  | 'crash'
  | 'finish'
  | 'launch-snap';

export interface ContinuousAudioState {
  speedMs: number;
  airborne: boolean;
  controlState: ControlState;
  active: boolean;
  rocketActive?: boolean;
  superRocket?: boolean;
  tornadoActive?: boolean;
  superTornado?: boolean;
  cryoActive?: boolean;
  gliderActive?: boolean;
}

/**
 * Self-contained procedural Web Audio synthesizer for Velocity Slingshot.
 * Zero external audio files — 100% offline PWA compatible & safely guarded for jsdom.
 */
class VelocitySoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private skidGain: GainNode | null = null;
  private skidFilter: BiquadFilterNode | null = null;
  private rocketGain: GainNode | null = null;
  private rocketFilter: BiquadFilterNode | null = null;
  private rocketOsc: OscillatorNode | null = null;
  private tornadoGain: GainNode | null = null;
  private tornadoFilter: BiquadFilterNode | null = null;
  private cryoIceGain: GainNode | null = null;
  private cryoIceFilter: BiquadFilterNode | null = null;
  private gliderGain: GainNode | null = null;
  private gliderFilter: BiquadFilterNode | null = null;
  private muted = false;
  private paused = false;
  private playingBgm = false;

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
        this.masterGain.gain.value = this.muted ? 0 : 0.7;
        this.masterGain.connect(this.ctx.destination);
        this.initContinuousLoops();
      } catch {
        return null;
      }
    }
    return this.ctx;
  }

  private initContinuousLoops(): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain) return;

    // Reusable 2s white-noise buffer for wind, skid, rocket, tornado, ice & thunder layers
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;

    // Wind / rushing air layer
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = buffer;
    windSrc.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 320;
    this.windFilter.Q.value = 1.2;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(this.windFilter).connect(this.windGain).connect(this.masterGain);
    windSrc.start();

    // Tire skid / gravel crunch layer
    const skidSrc = ctx.createBufferSource();
    skidSrc.buffer = buffer;
    skidSrc.loop = true;
    this.skidFilter = ctx.createBiquadFilter();
    this.skidFilter.type = 'bandpass';
    this.skidFilter.frequency.value = 1150;
    this.skidFilter.Q.value = 2.6;
    this.skidGain = ctx.createGain();
    this.skidGain.gain.value = 0;
    skidSrc.connect(this.skidFilter).connect(this.skidGain).connect(this.masterGain);
    skidSrc.start();

    // Rocket jet afterburner continuous roar (IMP-4)
    const rocketNoise = ctx.createBufferSource();
    rocketNoise.buffer = buffer;
    rocketNoise.loop = true;
    this.rocketFilter = ctx.createBiquadFilter();
    this.rocketFilter.type = 'bandpass';
    this.rocketFilter.frequency.value = 420;
    this.rocketFilter.Q.value = 0.8;
    this.rocketGain = ctx.createGain();
    this.rocketGain.gain.value = 0;
    this.rocketOsc = ctx.createOscillator();
    this.rocketOsc.type = 'sawtooth';
    this.rocketOsc.frequency.value = 62;
    const rocketOscGain = ctx.createGain();
    rocketOscGain.gain.value = 0.28;
    rocketNoise.connect(this.rocketFilter).connect(this.rocketGain);
    this.rocketOsc.connect(rocketOscGain).connect(this.rocketGain);
    this.rocketGain.connect(this.masterGain);
    rocketNoise.start();
    this.rocketOsc.start();

    // Tornado LFO-modulated cyclone vortex loop (IMP-6)
    const tornadoNoise = ctx.createBufferSource();
    tornadoNoise.buffer = buffer;
    tornadoNoise.loop = true;
    this.tornadoFilter = ctx.createBiquadFilter();
    this.tornadoFilter.type = 'bandpass';
    this.tornadoFilter.frequency.value = 540;
    this.tornadoFilter.Q.value = 3.2;
    const tornadoLfo = ctx.createOscillator();
    tornadoLfo.type = 'sine';
    tornadoLfo.frequency.value = 4.5;
    const tornadoLfoGain = ctx.createGain();
    tornadoLfoGain.gain.value = 210;
    tornadoLfo.connect(tornadoLfoGain).connect(this.tornadoFilter.frequency);
    this.tornadoGain = ctx.createGain();
    this.tornadoGain.gain.value = 0;
    tornadoNoise.connect(this.tornadoFilter).connect(this.tornadoGain).connect(this.masterGain);
    tornadoNoise.start();
    tornadoLfo.start();

    // Cryo grounded moving-on-ice skating hiss loop (IMP-7)
    const cryoNoise = ctx.createBufferSource();
    cryoNoise.buffer = buffer;
    cryoNoise.loop = true;
    this.cryoIceFilter = ctx.createBiquadFilter();
    this.cryoIceFilter.type = 'bandpass';
    this.cryoIceFilter.frequency.value = 3100;
    this.cryoIceFilter.Q.value = 4.2;
    this.cryoIceGain = ctx.createGain();
    this.cryoIceGain.gain.value = 0;
    cryoNoise.connect(this.cryoIceFilter).connect(this.cryoIceGain).connect(this.masterGain);
    cryoNoise.start();

    // Hang-glider smooth air-soar loop (NP1)
    const gliderNoise = ctx.createBufferSource();
    gliderNoise.buffer = buffer;
    gliderNoise.loop = true;
    this.gliderFilter = ctx.createBiquadFilter();
    this.gliderFilter.type = 'bandpass';
    this.gliderFilter.frequency.value = 780;
    this.gliderFilter.Q.value = 1.6;
    this.gliderGain = ctx.createGain();
    this.gliderGain.gain.value = 0;
    gliderNoise.connect(this.gliderFilter).connect(this.gliderGain).connect(this.masterGain);
    gliderNoise.start();
  }

  unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended' && !this.paused) {
      void ctx.resume().catch(() => {});
    }
    this.startBgmLoop();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.7, this.ctx.currentTime, 0.04);
    }
    if (muted) {
      this.silenceLoops();
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.silenceLoops();
    } else if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  private silenceLoops(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.windGain?.gain.setTargetAtTime(0, now, 0.06);
    this.skidGain?.gain.setTargetAtTime(0, now, 0.06);
    this.rocketGain?.gain.setTargetAtTime(0, now, 0.08);
    this.tornadoGain?.gain.setTargetAtTime(0, now, 0.08);
    this.cryoIceGain?.gain.setTargetAtTime(0, now, 0.06);
    this.gliderGain?.gain.setTargetAtTime(0, now, 0.08);
  }

  private startBgmLoop(): void {
    if (this.playingBgm || typeof window === 'undefined') return;
    this.playingBgm = true;
    // Upbeat 118 BPM off-road synth bass + gentle lead pulse (D minor pentatonic)
    const bassNotes = [73.42, 73.42, 87.31, 98.0, 110.0, 98.0, 87.31, 82.41];
    const arpNotes = [293.66, 349.23, 440.0, 523.25, 440.0, 392.0, 349.23, 293.66];

    this.bgmTimer = window.setInterval(() => {
      if (this.muted || this.paused || !this.ctx || !this.masterGain) return;
      if (this.ctx.state !== 'running') return;

      const now = this.ctx.currentTime;
      const step = this.bgmStep % 8;
      this.bgmStep += 1;

      // Soft warm bass pulse
      const bOsc = this.ctx.createOscillator();
      const bGain = this.ctx.createGain();
      const bFilter = this.ctx.createBiquadFilter();
      bOsc.type = 'triangle';
      bOsc.frequency.setValueAtTime(bassNotes[step], now);
      bFilter.type = 'lowpass';
      bFilter.frequency.value = 320;
      bGain.gain.setValueAtTime(0.055, now);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
      bOsc.connect(bFilter).connect(bGain).connect(this.masterGain);
      bOsc.start(now);
      bOsc.stop(now + 0.25);

      // Light twinkling adventure synth arp on alternating beats
      if (step % 2 === 0 || this.bgmStep % 16 > 11) {
        const aOsc = this.ctx.createOscillator();
        const aGain = this.ctx.createGain();
        aOsc.type = 'sine';
        aOsc.frequency.setValueAtTime(arpNotes[(step + Math.floor(this.bgmStep / 8)) % 8], now);
        aGain.gain.setValueAtTime(0.025, now);
        aGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        aOsc.connect(aGain).connect(this.masterGain);
        aOsc.start(now);
        aOsc.stop(now + 0.2);
      }

      // Soft kick thump on beats 0 & 4
      if (step % 4 === 0) {
        const kOsc = this.ctx.createOscillator();
        const kGain = this.ctx.createGain();
        kOsc.type = 'sine';
        kOsc.frequency.setValueAtTime(118, now);
        kOsc.frequency.exponentialRampToValueAtTime(38, now + 0.11);
        kGain.gain.setValueAtTime(0.075, now);
        kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        kOsc.connect(kGain).connect(this.masterGain);
        kOsc.start(now);
        kOsc.stop(now + 0.13);
      }
    }, 254); // ~118 BPM eighth-note pulse
  }

  updateContinuousAudio(opts: ContinuousAudioState): void {
    const {
      speedMs,
      airborne,
      controlState,
      active,
      rocketActive = false,
      superRocket = false,
      tornadoActive = false,
      superTornado = false,
      cryoActive = false,
      gliderActive = false,
    } = opts;
    if (!this.ctx || !this.windGain || !this.windFilter || !this.skidGain || !this.skidFilter) {
      return;
    }
    if (this.muted || this.paused || !active || this.ctx.state !== 'running') {
      this.silenceLoops();
      return;
    }

    const now = this.ctx.currentTime;
    const normSpeed = Math.max(0, Math.min(1, speedMs / 36));
    this.windFilter.frequency.setTargetAtTime(280 + normSpeed * 1150, now, 0.08);
    this.windGain.gain.setTargetAtTime(0.008 + normSpeed * (airborne ? 0.085 : 0.055), now, 0.08);

    const skidTarget =
      airborne || speedMs < 2.5
        ? 0
        : controlState === 'slip-serious'
          ? 0.095
          : controlState === 'slip-slight'
            ? 0.045
            : controlState === 'low-friction'
              ? 0.022
              : 0;
    this.skidFilter.frequency.setTargetAtTime(
      controlState === 'slip-serious' ? 1480 : 960,
      now,
      0.06,
    );
    this.skidGain.gain.setTargetAtTime(skidTarget, now, 0.06);

    // Rocket afterburner jet roar
    if (this.rocketGain && this.rocketFilter && this.rocketOsc) {
      this.rocketFilter.frequency.setTargetAtTime(
        (superRocket ? 680 : 420) + normSpeed * 420,
        now,
        0.07,
      );
      this.rocketOsc.frequency.setTargetAtTime(
        (superRocket ? 92 : 62) + normSpeed * 38,
        now,
        0.07,
      );
      this.rocketGain.gain.setTargetAtTime(
        rocketActive ? (superRocket ? 0.19 : 0.14) : 0,
        now,
        0.09,
      );
    }

    // Tornado swirling cyclone loop
    if (this.tornadoGain && this.tornadoFilter) {
      this.tornadoFilter.frequency.setTargetAtTime(superTornado ? 660 : 520, now, 0.08);
      this.tornadoGain.gain.setTargetAtTime(
        tornadoActive ? (superTornado ? 0.17 : 0.12) : 0,
        now,
        0.08,
      );
    }

    // Cryo ice-skating sound ONLY when grounded and moving (IMP-7)
    if (this.cryoIceGain && this.cryoIceFilter) {
      const iceMoving = cryoActive && !airborne && speedMs > 1.5;
      this.cryoIceFilter.frequency.setTargetAtTime(2800 + normSpeed * 1400, now, 0.06);
      this.cryoIceGain.gain.setTargetAtTime(
        iceMoving ? 0.032 + normSpeed * 0.062 : 0,
        now,
        0.06,
      );
    }

    // Hang-glider wind-soar loop
    if (this.gliderGain && this.gliderFilter) {
      this.gliderFilter.frequency.setTargetAtTime(720 + normSpeed * 340, now, 0.08);
      this.gliderGain.gain.setTargetAtTime(gliderActive && airborne ? 0.085 : 0, now, 0.08);
    }
  }

  private playNoiseBurst(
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
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + durationSec);
    src.connect(filter).connect(gain).connect(this.masterGain);
    src.start(t);
    src.stop(t + durationSec + 0.03);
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
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + durationSec);
    osc.connect(gain).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + durationSec + 0.02);
  }

  playEffect(sound: SoundKey): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    switch (sound) {
      case 'launch-snap':
        this.playTone(130, 520, 0.22, 'sawtooth', 0.14);
        this.playTone(300, 90, 0.16, 'triangle', 0.16);
        break;
      case 'dash-pad':
        this.playTone(320, 880, 0.18, 'sawtooth', 0.1);
        this.playTone(480, 1120, 0.18, 'sine', 0.08, 0.04);
        break;
      case 'jump-ramp':
        this.playTone(220, 580, 0.24, 'triangle', 0.12);
        break;
      case 'land':
        this.playTone(140, 48, 0.12, 'sine', 0.16);
        break;
      case 'powerup-rocket':
        // Deep ignition boom + roaring filtered noise blast (IMP-4)
        this.playTone(120, 38, 0.34, 'sine', 0.24);
        this.playTone(110, 440, 0.38, 'sawtooth', 0.16);
        this.playNoiseBurst('bandpass', 180, 960, 0.9, 0.45, 0.22);
        this.playTone(220, 880, 0.28, 'square', 0.05, 0.06);
        break;
      case 'powerup-shield':
        this.playTone(440, 880, 0.28, 'sine', 0.11);
        this.playTone(660, 1320, 0.24, 'triangle', 0.07, 0.06);
        break;
      case 'shield-break':
        this.playTone(900, 160, 0.28, 'sawtooth', 0.16);
        this.playNoiseBurst('highpass', 1800, 600, 1.4, 0.22, 0.14);
        break;
      case 'powerup-shockwave':
        // Electric lightning crackle + rolling thunderclap (IMP-5)
        this.playNoiseBurst('highpass', 2600, 900, 1.6, 0.09, 0.2, 0);
        this.playNoiseBurst('highpass', 3200, 1200, 1.8, 0.08, 0.18, 0.07);
        this.playNoiseBurst('highpass', 2200, 750, 1.4, 0.1, 0.15, 0.13);
        this.playTone(1450, 160, 0.24, 'sawtooth', 0.13);
        this.playNoiseBurst('lowpass', 360, 95, 0.8, 0.65, 0.28, 0.04);
        this.playTone(150, 44, 0.36, 'sine', 0.22);
        break;
      case 'powerup-tornado':
        // Vortex spool-up whoosh (IMP-6)
        this.playNoiseBurst('bandpass', 260, 880, 3.0, 0.38, 0.18);
        this.playTone(240, 720, 0.3, 'sawtooth', 0.09);
        this.playTone(720, 290, 0.28, 'triangle', 0.09, 0.16);
        break;
      case 'tornado-end':
        // Exit boost release whoosh (IMP-6)
        this.playNoiseBurst('bandpass', 340, 1500, 1.6, 0.26, 0.16);
        this.playTone(360, 820, 0.22, 'sine', 0.12);
        break;
      case 'powerup-cryo':
        this.playTone(880, 1480, 0.22, 'sine', 0.09);
        this.playTone(1174, 1760, 0.22, 'sine', 0.08, 0.07);
        this.playNoiseBurst('highpass', 3000, 1800, 2.2, 0.24, 0.09);
        break;
      case 'powerup-glider':
        this.playNoiseBurst('bandpass', 320, 1100, 1.2, 0.22, 0.16);
        this.playTone(349, 523, 0.18, 'triangle', 0.11);
        this.playTone(523, 698, 0.22, 'sine', 0.11, 0.08);
        break;
      case 'powerup-titan':
        this.playTone(180, 42, 0.42, 'sawtooth', 0.2);
        this.playTone(90, 36, 0.48, 'sine', 0.24, 0.04);
        this.playNoiseBurst('lowpass', 480, 110, 0.9, 0.35, 0.16);
        break;
      case 'titan-smash':
        this.playTone(110, 32, 0.28, 'sawtooth', 0.22);
        this.playNoiseBurst('lowpass', 620, 140, 0.8, 0.24, 0.2);
        break;
      case 'super-powerup':
        // Layered prism harmonic Super chord + sub boom (IMP-2)
        this.playTone(85, 36, 0.52, 'sine', 0.26);
        this.playTone(523.25, 1046.5, 0.42, 'triangle', 0.14, 0);
        this.playTone(659.25, 1318.5, 0.44, 'triangle', 0.13, 0.06);
        this.playTone(783.99, 1567.98, 0.52, 'sine', 0.15, 0.12);
        this.playNoiseBurst('bandpass', 600, 2400, 1.4, 0.32, 0.14, 0.02);
        break;
      case 'biome-portal':
        this.playTone(392, 587, 0.22, 'sine', 0.1);
        this.playTone(587, 880, 0.3, 'triangle', 0.1, 0.09);
        break;
      case 'light-smash':
        this.playTone(180, 62, 0.16, 'square', 0.12);
        break;
      case 'heavy-smash':
        this.playTone(140, 42, 0.24, 'sawtooth', 0.16);
        break;
      case 'near-miss':
        this.playTone(660, 990, 0.12, 'triangle', 0.09);
        break;
      case 'stunt-start':
        this.playTone(440, 660, 0.14, 'triangle', 0.11);
        this.playTone(554, 880, 0.18, 'triangle', 0.11, 0.09);
        this.playTone(659, 1108, 0.26, 'sine', 0.12, 0.18);
        break;
      case 'checkpoint':
        this.playTone(523, 659, 0.14, 'triangle', 0.13);
        this.playTone(659, 784, 0.14, 'triangle', 0.13, 0.1);
        this.playTone(784, 1046, 0.28, 'sine', 0.14, 0.2);
        break;
      case 'slot-full':
        this.playTone(210, 120, 0.18, 'square', 0.11);
        this.playTone(165, 95, 0.18, 'square', 0.11, 0.11);
        break;
      case 'slot-tick':
        this.playTone(720, 520, 0.035, 'square', 0.04);
        break;
      case 'slot-reveal':
        this.playTone(523, 784, 0.16, 'triangle', 0.12);
        this.playTone(784, 1046, 0.22, 'sine', 0.12, 0.1);
        break;
      case 'slot-collect':
        this.playTone(587, 880, 0.14, 'sine', 0.1);
        break;
      case 'skid-slight':
        this.playTone(260, 190, 0.14, 'triangle', 0.06);
        break;
      case 'skid-serious':
        this.playTone(420, 160, 0.24, 'sawtooth', 0.09);
        break;
      case 'stall-rescue':
        this.playTone(300, 760, 0.22, 'triangle', 0.12);
        break;
      case 'crash':
        this.playTone(150, 34, 0.36, 'sawtooth', 0.18);
        break;
      case 'speed-ring-enter':
        // Bright ascending golden magic arpeggio + energy surge
        this.playNoiseBurst('bandpass', 420, 2200, 1.5, 0.32, 0.18);
        this.playTone(587.33, 880, 0.16, 'triangle', 0.14, 0);
        this.playTone(739.99, 1174.66, 0.18, 'triangle', 0.14, 0.06);
        this.playTone(880, 1479.98, 0.28, 'sine', 0.15, 0.12);
        break;
      case 'speed-ring-exit':
        // Heavy Titan lock-break bass drop
        this.playTone(220, 48, 0.34, 'sawtooth', 0.2);
        this.playNoiseBurst('lowpass', 900, 140, 1.2, 0.26, 0.18);
        break;
      case 'speed-ring-end':
        // Soft descending release tone
        this.playTone(880, 440, 0.28, 'sine', 0.12);
        this.playTone(659.25, 329.63, 0.24, 'triangle', 0.09, 0.08);
        break;
      case 'special-token':
        // Grand heroic 4-note star fanfare chord
        this.playTone(523.25, 1046.5, 0.36, 'triangle', 0.14, 0);
        this.playTone(659.25, 1318.51, 0.38, 'triangle', 0.14, 0.07);
        this.playTone(783.99, 1567.98, 0.42, 'sine', 0.15, 0.14);
        this.playTone(1046.5, 2093.0, 0.5, 'sine', 0.16, 0.21);
        break;
      case 'finish':
      case 'ski-jump-launch':
        this.playTone(523, 659, 0.16, 'triangle', 0.14);
        this.playTone(659, 784, 0.16, 'triangle', 0.14, 0.12);
        this.playTone(784, 1046, 0.2, 'triangle', 0.14, 0.24);
        this.playTone(1046, 1318, 0.42, 'sine', 0.15, 0.38);
        break;
      default:
        break;
    }
  }

  dispose(): void {
    if (this.bgmTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    this.playingBgm = false;
    this.silenceLoops();
  }
}

export const soundEngine = new VelocitySoundEngine();
