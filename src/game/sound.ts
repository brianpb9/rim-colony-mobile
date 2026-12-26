// RimFront Audio Engine — Mobile-Safe Web Audio Synthesizer
// Features:
// 1. iOS Safari & Android Chrome first-touch AudioContext unlock (silent buffer + resume)
// 2. RimWorld-inspired Space-Western Acoustic Guitar & Frontier Pad BGM
// 3. Dynamic Combat / Raid Percussion Music crossfade + Rain ambient bed
// 4. Layered, punchy SFX with master DynamicsCompressor so mobile speakers sound crisp

export type MusicMode = 'title' | 'peace' | 'combat';

export type SfxType =
  | 'click'
  | 'build'
  | 'chop'
  | 'mine'
  | 'shoot'
  | 'hit'
  | 'alert'
  | 'good'
  | 'draft'
  | 'trade'
  | 'trap'
  | 'nuzzle'
  | 'charge'
  | 'droppod'
  | 'victory';

// D-Dorian / A-Minor Frontier guitar voicings (Hz)
const PEACE_CHORDS: number[][] = [
  [146.83, 220.0, 293.66, 349.23, 440.0, 523.25], // Dm7 / Dm9
  [130.81, 196.0, 261.63, 329.63, 392.0, 493.88], // Cmaj7
  [110.0, 164.81, 220.0, 261.63, 329.63, 392.0], // Am7
  [98.0, 146.83, 196.0, 246.94, 293.66, 392.0], // G6
  [116.54, 174.61, 233.08, 293.66, 349.23, 440.0], // Bbmaj7
  [110.0, 164.81, 220.0, 277.18, 329.63, 440.0], // A7sus -> frontier resolve
];

const COMBAT_BASS_NOTES = [73.42, 73.42, 87.31, 73.42, 98.0, 87.31, 65.41, 73.42]; // D2, F2, G2, C2

class SoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  public muted = false;
  public musicMuted = false;

  private musicTimer: number | null = null;
  private musicMode: MusicMode = 'title';
  private isRaining = false;
  private stepIdx = 0;
  private chordIdx = 0;
  private unlocked = false;

  constructor() {
    if (typeof window !== 'undefined') {
      const unlockHandler = () => {
        this.unlock();
      };
      window.addEventListener('pointerdown', unlockHandler, { passive: true });
      window.addEventListener('touchstart', unlockHandler, { passive: true });
      window.addEventListener('keydown', unlockHandler, { passive: true });
    }
  }

  private initGraph(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.18;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.85;

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.92;

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicMuted ? 0 : 0.42;

      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;

      this.sfxGain.connect(compressor);
      this.musicGain.connect(compressor);
      this.rainGain.connect(compressor);
      compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Pre-generate 2 seconds of white noise for gunshots, wood/stone impacts, rain & drop pods
      const length = this.ctx.sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    return this.ctx;
  }

  public unlock(): boolean {
    const ctx = this.initGraph();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (!this.unlocked) {
      try {
        // 1-sample silent buffer unlocks iOS Safari WebAudio reliably
        const buf = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.start(0);
        this.unlocked = true;
      } catch {
        // ignore
      }
    }
    this.ensureMusicLoop();
    this.ensureRainLoop();
    this.syncGains();
    return ctx.state === 'running' || this.unlocked;
  }

  public isAudioRunning(): boolean {
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  public setMuted(m: boolean) {
    this.muted = m;
    if (!m) {
      this.unlock();
    }
    this.syncGains();
  }

  public setMusicMuted(m: boolean) {
    this.musicMuted = m;
    if (!m && !this.muted) {
      this.unlock();
    }
    this.syncGains();
  }

  public setMusicMode(mode: MusicMode) {
    if (this.musicMode === mode) return;
    this.musicMode = mode;
    this.stepIdx = 0;
  }

  public setRaining(raining: boolean) {
    this.isRaining = raining;
    if (this.ctx && this.rainGain) {
      const target = !this.muted && !this.musicMuted && raining ? 0.14 : 0;
      this.rainGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.45);
    }
  }

  private syncGains() {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.rainGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.85, now, 0.04);
    this.musicGain.gain.setTargetAtTime(this.musicMuted ? 0 : 0.42, now, 0.08);
    this.rainGain.gain.setTargetAtTime(
      !this.muted && !this.musicMuted && this.isRaining ? 0.14 : 0,
      now,
      0.35
    );
  }

  private ensureRainLoop() {
    if (!this.ctx || !this.noiseBuffer || !this.rainGain || this.rainSource) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1150;
      filter.Q.value = 0.65;

      src.connect(filter);
      filter.connect(this.rainGain);
      src.start();
      this.rainSource = src;
    } catch {
      // ignore
    }
  }

  private ensureMusicLoop() {
    if (this.musicTimer !== null || typeof window === 'undefined') return;
    // Play an immediate gentle opening note shortly after unlock
    this.tickMusic();
    this.musicTimer = window.setInterval(() => {
      this.tickMusic();
    }, 460);
  }

  private playAcousticGuitarNote(freq: number, time: number, duration: number, volume: number) {
    if (!this.ctx || !this.musicGain) return;
    // Two slightly detuned oscillators + warm low-pass envelope for western acoustic guitar timbre
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc1.type = 'triangle';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 1.002, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(2800, freq * 5.2), time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(380, freq * 1.4), time + duration * 0.85);
    filter.Q.value = 1.2;

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(volume * 0.35, time + duration * 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    const osc2Gain = this.ctx.createGain();
    osc2Gain.gain.value = 0.22;

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + duration + 0.04);
    osc2.stop(time + duration + 0.04);
  }

  private playWarmPad(freqs: number[], time: number, duration: number, volume: number) {
    if (!this.ctx || !this.musicGain) return;
    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, time);

      filter.type = 'lowpass';
      filter.frequency.value = 620;

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(volume, time + 0.7);
      gain.gain.setValueAtTime(volume * 0.85, time + duration - 0.8);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);

      osc.start(time);
      osc.stop(time + duration + 0.05);
    }
  }

  private playCombatDrum(time: number, accent: boolean) {
    if (!this.ctx || !this.musicGain) return;
    // Deep tribal/frontier war drum
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(accent ? 115 : 88, time);
    osc.frequency.exponentialRampToValueAtTime(38, time + 0.16);
    gain.gain.setValueAtTime(accent ? 0.34 : 0.2, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.19);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + 0.2);

    if (accent && this.noiseBuffer) {
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1400;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.12, time);
      ng.gain.exponentialRampToValueAtTime(0.001, time + 0.08);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(this.musicGain);
      n.start(time);
      n.stop(time + 0.09);
    }
  }

  private tickMusic() {
    if (this.muted || this.musicMuted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + 0.02;

    if (this.musicMode === 'combat') {
      // Driving RimWorld raid pulse
      const beat = this.stepIdx % 8;
      this.playCombatDrum(now, beat === 0 || beat === 3 || beat === 6);
      const bassNote = COMBAT_BASS_NOTES[beat];
      this.playAcousticGuitarNote(bassNote * 2, now, 0.35, 0.22);
      if (beat % 2 === 0) {
        this.playAcousticGuitarNote(bassNote * 3, now + 0.22, 0.24, 0.14);
      }
      if (beat === 0) {
        this.playWarmPad([146.83, 174.61, 220.0], now, 3.2, 0.06);
      }
      this.stepIdx++;
      return;
    }

    // Peaceful / Title Space-Western RimWorld Acoustic Guitar Picking
    const chord = PEACE_CHORDS[this.chordIdx % PEACE_CHORDS.length];
    const barStep = this.stepIdx % 8;

    if (barStep === 0) {
      // Warm atmospheric frontier pad + root bass pluck
      this.playWarmPad([chord[0], chord[2]], now, 3.5, this.musicMode === 'title' ? 0.09 : 0.065);
      this.playAcousticGuitarNote(chord[0], now, 2.2, 0.24);
      this.playAcousticGuitarNote(chord[2], now + 0.04, 1.8, 0.15);
    } else if (barStep === 1) {
      this.playAcousticGuitarNote(chord[3], now, 1.5, 0.16);
    } else if (barStep === 2) {
      this.playAcousticGuitarNote(chord[4], now, 1.6, 0.17);
    } else if (barStep === 3) {
      // Gentle rest or soft inner string
      if (Math.random() < 0.65) {
        this.playAcousticGuitarNote(chord[1], now, 1.3, 0.13);
      }
    } else if (barStep === 4) {
      this.playAcousticGuitarNote(chord[5], now, 1.9, 0.18);
    } else if (barStep === 5) {
      this.playAcousticGuitarNote(chord[3], now, 1.4, 0.14);
    } else if (barStep === 6) {
      if (Math.random() < 0.75) {
        this.playAcousticGuitarNote(chord[2], now, 1.5, 0.15);
      }
    } else if (barStep === 7) {
      // Subtle slide-lead melody note on rare beats (classic Alistair Lindsay RimWorld vibe)
      if (Math.random() < 0.55) {
        this.playAcousticGuitarNote(chord[4] * 1.5, now, 1.6, 0.11);
      }
      this.chordIdx = (this.chordIdx + 1) % PEACE_CHORDS.length;
    }

    this.stepIdx++;
  }

  private playNoiseBurst(
    now: number,
    duration: number,
    filterType: BiquadFilterType,
    freq: number,
    volume: number,
    q = 1
  ) {
    if (!this.ctx || !this.noiseBuffer || !this.sfxGain) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.value = q;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now, Math.random() * 0.8);
    src.stop(now + duration + 0.02);
  }

  private playTone(
    now: number,
    oscType: OscillatorType,
    startFreq: number,
    endFreq: number,
    duration: number,
    volume: number,
    delay = 0
  ) {
    if (!this.ctx || !this.sfxGain) return;
    const t = now + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = oscType;
    osc.frequency.setValueAtTime(startFreq, t);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + duration);
    }
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  public play(type: SfxType) {
    if (this.muted) return;
    const ctx = this.initGraph();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;

    switch (type) {
      case 'click':
        this.playTone(now, 'triangle', 680, 340, 0.045, 0.22);
        this.playNoiseBurst(now, 0.02, 'highpass', 2200, 0.08);
        break;

      case 'build':
        // Double hammer wood/steel tap
        this.playTone(now, 'triangle', 220, 120, 0.07, 0.28);
        this.playNoiseBurst(now, 0.045, 'bandpass', 900, 0.22, 1.5);
        this.playTone(now, 'triangle', 320, 210, 0.09, 0.24, 0.065);
        this.playNoiseBurst(now + 0.065, 0.05, 'bandpass', 1200, 0.18, 1.5);
        break;

      case 'chop':
        // Crisp axe-into-wood thwack
        this.playTone(now, 'triangle', 190, 68, 0.08, 0.24);
        this.playNoiseBurst(now, 0.06, 'bandpass', 720, 0.26, 1.4);
        break;

      case 'mine':
        // Metallic pickaxe clang + stone chip
        this.playTone(now, 'triangle', 1420, 980, 0.09, 0.18);
        this.playTone(now, 'sine', 2180, 1850, 0.07, 0.12);
        this.playNoiseBurst(now, 0.05, 'highpass', 1800, 0.16);
        break;

      case 'shoot':
        // Punchy gunshot crack + low barrel thump
        this.playNoiseBurst(now, 0.11, 'bandpass', 1350, 0.38, 0.8);
        this.playTone(now, 'sawtooth', 260, 58, 0.11, 0.26);
        break;

      case 'charge':
        // Sci-fi RimWorld Charge Rifle plasma snap
        this.playNoiseBurst(now, 0.08, 'highpass', 2600, 0.24);
        this.playTone(now, 'sawtooth', 1240, 260, 0.13, 0.24);
        this.playTone(now, 'sine', 520, 140, 0.14, 0.2);
        break;

      case 'hit':
        this.playNoiseBurst(now, 0.07, 'lowpass', 750, 0.28);
        this.playTone(now, 'sawtooth', 165, 52, 0.09, 0.24);
        break;

      case 'draft':
        // Crisp tactical readiness double-chime
        this.playTone(now, 'triangle', 392, 392, 0.08, 0.26);
        this.playTone(now, 'triangle', 587.33, 587.33, 0.14, 0.28, 0.065);
        this.playNoiseBurst(now, 0.03, 'highpass', 2400, 0.1);
        break;

      case 'trade':
        // Silver coin clink
        this.playTone(now, 'sine', 1318.5, 1318.5, 0.12, 0.24);
        this.playTone(now, 'sine', 1760, 1760, 0.18, 0.26, 0.06);
        this.playTone(now, 'triangle', 2093, 2093, 0.2, 0.18, 0.12);
        break;

      case 'alert':
        // Urgent RimWorld red-letter alarm
        this.playTone(now, 'sawtooth', 440, 440, 0.14, 0.28);
        this.playTone(now, 'sawtooth', 349.23, 349.23, 0.14, 0.28, 0.15);
        this.playTone(now, 'sawtooth', 440, 415, 0.24, 0.3, 0.3);
        break;

      case 'good':
        // Warm frontier major strum
        this.playTone(now, 'triangle', 440, 440, 0.22, 0.22);
        this.playTone(now, 'triangle', 554.37, 554.37, 0.25, 0.22, 0.065);
        this.playTone(now, 'triangle', 659.25, 659.25, 0.32, 0.24, 0.13);
        break;

      case 'trap':
        this.playNoiseBurst(now, 0.12, 'bandpass', 1100, 0.34, 1.0);
        this.playTone(now, 'sawtooth', 480, 62, 0.16, 0.32);
        break;

      case 'nuzzle':
        this.playTone(now, 'sine', 440, 660, 0.11, 0.2);
        this.playTone(now, 'sine', 660, 784, 0.1, 0.16, 0.08);
        break;

      case 'droppod':
        // Reentry fire whoosh + heavy orbital touchdown thud
        this.playNoiseBurst(now, 0.36, 'lowpass', 950, 0.42);
        this.playTone(now, 'triangle', 155, 28, 0.42, 0.42);
        this.playTone(now, 'sawtooth', 95, 34, 0.3, 0.24, 0.04);
        break;

      case 'victory':
        this.playTone(now, 'triangle', 523.25, 523.25, 0.22, 0.28);
        this.playTone(now, 'triangle', 659.25, 659.25, 0.24, 0.28, 0.11);
        this.playTone(now, 'triangle', 783.99, 783.99, 0.28, 0.3, 0.22);
        this.playTone(now, 'triangle', 1046.5, 1046.5, 0.65, 0.34, 0.34);
        break;
    }
  }
}

export const sound = new SoundManager();
